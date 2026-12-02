/**
 * Universal Photo App PocketBase Configuration
 * Automatically uses https://pb.pinkmilk.eu in production (Leaseweb) and local PocketBase in local dev.
 */
const CONFIG = {
    PB_URL: (typeof window !== 'undefined' && window.location && window.location.protocol === 'https:')
        ? 'https://pb.pinkmilk.eu'
        : 'http://127.0.0.1:8090',
    COLLECTION_TEAMS: 'teamx',
    COLLECTION_PLAYERS: 'allplayers',
};
