/**
 * Universal Live Show Photo & Video Sharing App (TeamX / RankingNW / PubQuiz)
 * Self-hosted on Leaseweb alongside PocketBase (pb.pinkmilk.eu) with zero external CDN dependencies.
 */

const ALLOWED_RETURN_HOSTS = new Set(['localhost', '127.0.0.1']);
const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB cap to protect venue mobile bandwidth

function isAllowedReturnUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    if (rawUrl.startsWith('/') && !rawUrl.startsWith('//')) return true;
    try {
        const parsed = new URL(rawUrl, window.location.origin);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
        const host = parsed.hostname.toLowerCase();
        if (ALLOWED_RETURN_HOSTS.has(host)) return true;
        if (host === 'pinkmilk.eu' || host.endsWith('.pinkmilk.eu')) return true;
        if (host === 'dukowa.eu' || host.endsWith('.dukowa.eu')) return true;
        return false;
    } catch {
        return false;
    }
}

class TeamXMedia {
    constructor() {
        const pbUrl = (typeof CONFIG !== 'undefined' && CONFIG.PB_URL) ? CONFIG.PB_URL : 'https://pb.pinkmilk.eu';
        this.pb = new PocketBase(pbUrl);
        this.showId = null;
        this.showNameOverride = null;
        this.playerName = 'Onbekende Speler';
        this.teamNumber = 0;
        this.returnUrl = null;
        this.returnLabel = null;
        this.photosOnly = false;
        this.showRecord = null;
        this.mediaList = [];

        this.parseUrlParams();
        this.initializeElements();
        this.setupBackButton();
        this.initialize();
    }

    parseUrlParams() {
        const params = new URLSearchParams(window.location.search);
        this.showId = (params.get('showId') || '').replace(/["\\]/g, '').trim();
        this.showNameOverride = (params.get('showName') || '').trim();
        this.playerName = params.get('playerName') || 'Onbekende Speler';
        this.teamNumber = parseInt(params.get('team'), 10) || 0;
        this.photosOnly = params.get('photosOnly') === '1';

        const candidateReturn = params.get('returnUrl');
        if (candidateReturn && isAllowedReturnUrl(candidateReturn)) {
            this.returnUrl = candidateReturn;
        }
        this.returnLabel = params.get('returnLabel') || (this.returnUrl ? 'Terug naar de Show' : 'Terug naar de Quiz');
    }

    setupBackButton() {
        const backBtn = document.getElementById('backToQuizBtn');
        const labelEl = document.getElementById('backToQuizLabel');
        if (!backBtn) return;

        if (labelEl && this.returnLabel) {
            labelEl.textContent = this.returnLabel;
        }

        if (this.returnUrl) {
            backBtn.href = this.returnUrl;
            // If opened in a new tab (_blank), close tab if possible or navigate directly to returnUrl
            backBtn.addEventListener('click', (e) => {
                if (window.opener && !window.opener.closed) {
                    e.preventDefault();
                    window.close();
                }
            });
            return;
        }

        const hubUrl = new URL('./', window.location.href);
        if (this.showId) {
            hubUrl.searchParams.set('showId', this.showId);
        }
        backBtn.href = hubUrl.toString();
    }

    initializeElements() {
        this.elements = {
            showName: document.getElementById('showName'),
            mediaInput: document.getElementById('mediaInput'),
            uploadBtnText: document.getElementById('uploadBtnText'),
            uploadProgressContainer: document.getElementById('uploadProgressContainer'),
            progressStatus: document.getElementById('progressStatus'),
            progressBar: document.getElementById('progressBar'),
            galleryGrid: document.getElementById('galleryGrid'),
            noMediaMsg: document.getElementById('noMediaMsg'),
            lightbox: document.getElementById('lightbox'),
            lightboxClose: document.querySelector('.lightbox-close'),
            lightboxImg: document.getElementById('lightboxImg'),
            lightboxVideo: document.getElementById('lightboxVideo'),
            lightboxCaption: document.getElementById('lightboxCaption')
        };

        if (this.photosOnly && this.elements.mediaInput) {
            this.elements.mediaInput.setAttribute('accept', 'image/*');
            if (this.elements.uploadBtnText) {
                this.elements.uploadBtnText.textContent = 'Maak of kies een foto';
            }
        }
    }

    async initialize() {
        if (!this.showId) {
            this.elements.showName.textContent = 'Fout: Geen Show ID';
            return;
        }

        try {
            await this.loadShowData();
            await this.loadExistingMedia();
            this.setupRealtimeSubscription();
            this.setupEventListeners();
        } catch (error) {
            console.error('Initialization failed:', error);
            this.elements.showName.textContent = this.showNameOverride || 'Live Show Album';
        }
    }

    async loadShowData() {
        if (this.showNameOverride) {
            this.elements.showName.textContent = this.showNameOverride;
            return;
        }
        const teamCollection = (typeof CONFIG !== 'undefined' && CONFIG.COLLECTION_TEAMS) ? CONFIG.COLLECTION_TEAMS : 'teamx';
        try {
            this.showRecord = await this.pb.collection(teamCollection).getOne(this.showId, { $autoCancel: false });
            this.elements.showName.textContent = this.showRecord.show || 'Live Show Album';
            return;
        } catch {}

        try {
            const rankingRec = await this.pb.collection('ranking').getOne(this.showId, { $autoCancel: false });
            this.elements.showName.textContent = rankingRec.showname || rankingRec.gamename || 'Ranking Live Show';
            return;
        } catch {}

        this.elements.showName.textContent = 'Live Show Album';
    }

    async loadExistingMedia() {
        try {
            this.mediaList = await this.pb.collection('showmedia').getFullList({
                filter: `show_id = "${this.showId}"`,
                sort: '-created',
                $autoCancel: false
            });
            this.renderGallery();
        } catch (error) {
            console.error('Error loading gallery:', error);
            this.elements.noMediaMsg.style.display = 'block';
        }
    }

    setupRealtimeSubscription() {
        try {
            this.pb.collection('showmedia').subscribe('*', (e) => {
                if (e.record.show_id !== this.showId) return;
                if (e.action === 'create') {
                    if (!this.mediaList.find(m => m.id === e.record.id)) {
                        this.mediaList.unshift(e.record);
                        this.renderGallery();
                    }
                }
            });
        } catch (error) {
            console.error('Failed to setup realtime updates:', error);
        }
    }

    setupEventListeners() {
        this.elements.mediaInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                this.handleFileUpload(file);
            }
        });

        this.elements.lightboxClose.addEventListener('click', () => this.closeLightbox());
        this.elements.lightbox.addEventListener('click', (e) => {
            if (e.target === this.elements.lightbox) {
                this.closeLightbox();
            }
        });
    }

    renderGallery() {
        this.elements.galleryGrid.innerHTML = '';

        if (this.mediaList.length === 0) {
            this.elements.noMediaMsg.style.display = 'block';
            return;
        }

        this.elements.noMediaMsg.style.display = 'none';

        this.mediaList.forEach(item => {
            const fullUrl = this.pb.files.getUrl(item, item.file);
            // Use PocketBase 400x400 thumbnail in gallery grid so mobile phones don't download multi-MB originals!
            const thumbUrl = this.pb.files.getUrl(item, item.file, { thumb: '400x400' });
            const lowerFile = String(item.file || '').toLowerCase();
            const isVideo = lowerFile.endsWith('.mp4') ||
                            lowerFile.endsWith('.mov') ||
                            lowerFile.endsWith('.quicktime') ||
                            lowerFile.endsWith('.webm') ||
                            lowerFile.endsWith('.m4v');

            const itemDiv = document.createElement('div');
            itemDiv.className = 'gallery-item';

            if (isVideo) {
                const videoEl = document.createElement('video');
                videoEl.src = fullUrl + '#t=0.5';
                videoEl.preload = 'metadata';
                videoEl.playsInline = true;
                videoEl.muted = true;
                itemDiv.appendChild(videoEl);

                const badge = document.createElement('div');
                badge.className = 'video-badge';
                badge.textContent = '▶';
                itemDiv.appendChild(badge);
            } else {
                const imgEl = document.createElement('img');
                imgEl.src = thumbUrl;
                imgEl.loading = 'lazy';
                imgEl.decoding = 'async';
                imgEl.alt = `Geüpload door ${item.player_name || 'Speler'}`;
                imgEl.onerror = () => {
                    if (imgEl.src !== fullUrl) imgEl.src = fullUrl;
                };
                itemDiv.appendChild(imgEl);
            }

            const metaDiv = document.createElement('div');
            metaDiv.className = 'item-meta';
            metaDiv.textContent = item.player_name || 'Speler';
            itemDiv.appendChild(metaDiv);

            itemDiv.addEventListener('click', () => this.openLightbox(fullUrl, isVideo, item));
            this.elements.galleryGrid.appendChild(itemDiv);
        });
    }

    async handleFileUpload(file) {
        const isImage = file.type.startsWith('image/');
        const isVideo = file.type.startsWith('video/');

        if (!isImage && (!isVideo || this.photosOnly)) {
            alert(this.photosOnly ? 'Alleen foto-uploads zijn momenteel ingeschakeld.' : 'Selecteer een geldige foto of video.');
            return;
        }

        this.showProgress(true);
        this.updateProgress(10, 'Optimaliseren...');

        try {
            let fileToUpload = file;

            if (isImage) {
                // Compress photo client-side before upload (max 1400px, JPEG 0.78 -> ~120-250 KB)
                fileToUpload = await this.compressImage(file, 1400, 1400, 0.78);
            } else if (isVideo) {
                if (file.size > MAX_VIDEO_BYTES) {
                    throw new Error('Video is te groot (max 25 MB / ~15 sec). Maak een kortere selfie-video!');
                }
            }

            this.updateProgress(35, 'Verbinden...');

            const formData = new FormData();
            formData.append('show_id', this.showId);
            formData.append('file', fileToUpload, isImage ? 'photo.jpg' : file.name);
            formData.append('player_name', this.playerName);
            formData.append('team_number', this.teamNumber);

            this.updateProgress(60, 'Uploaden naar album...');

            await this.pb.collection('showmedia').create(formData, {
                $autoCancel: false
            });

            this.updateProgress(100, 'Succesvol geüpload!');
            setTimeout(() => this.showProgress(false), 1500);
            this.elements.mediaInput.value = '';
        } catch (error) {
            console.error('Upload failed:', error);
            alert(`Upload mislukt: ${error.message || error}`);
            this.showProgress(false);
        }
    }

    compressImage(file, maxWidth, maxHeight, quality) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = (event) => {
                const img = new Image();
                img.src = event.target.result;
                img.onload = () => {
                    let width = img.width;
                    let height = img.height;

                    if (width > height) {
                        if (width > maxWidth) {
                            height = Math.round((height * maxWidth) / width);
                            width = maxWidth;
                        }
                    } else if (height > maxHeight) {
                        width = Math.round((width * maxHeight) / height);
                        height = maxHeight;
                    }

                    const canvas = document.createElement('canvas');
                    canvas.width = width;
                    canvas.height = height;

                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, width, height);

                    canvas.toBlob((blob) => {
                        if (blob) resolve(blob);
                        else reject(new Error('Optimalisatie mislukt'));
                    }, 'image/jpeg', quality);
                };
                img.onerror = (err) => reject(err);
            };
            reader.onerror = (err) => reject(err);
        });
    }

    showProgress(show) {
        this.elements.uploadProgressContainer.style.display = show ? 'block' : 'none';
        if (!show) {
            this.elements.progressBar.style.width = '0%';
        }
    }

    updateProgress(percent, text) {
        this.elements.progressBar.style.width = `${percent}%`;
        this.elements.progressStatus.textContent = text;
    }

    openLightbox(url, isVideo, item) {
        this.elements.lightboxImg.style.display = 'none';
        this.elements.lightboxVideo.style.display = 'none';

        if (isVideo) {
            this.elements.lightboxVideo.src = url;
            this.elements.lightboxVideo.style.display = 'block';
            this.elements.lightboxVideo.play().catch(() => {});
        } else {
            this.elements.lightboxImg.src = url;
            this.elements.lightboxImg.style.display = 'block';
        }

        const teamLabel = item.team_number ? ` (Team ${item.team_number})` : '';
        this.elements.lightboxCaption.textContent = `Geüpload door ${item.player_name || 'Speler'}${teamLabel}`;
        this.elements.lightbox.style.display = 'flex';
    }

    closeLightbox() {
        this.elements.lightboxVideo.pause();
        this.elements.lightboxVideo.src = '';
        this.elements.lightboxImg.src = '';
        this.elements.lightbox.style.display = 'none';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new TeamXMedia();
});
