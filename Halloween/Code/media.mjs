export function resolveHalloweenMedia(fileName) {
    if (!fileName) return '';
    if (/^https?:\/\//i.test(fileName)) return fileName;

    let clean = fileName.trim();
    if (clean.startsWith('/')) return clean;

    const aliasMap = {
      'teamnaam': 'RankingNaam.mp4',
      'teamyell': 'RankingKreet.mp4',
      'selfie': 'RankingSelfie.mp4',
      'trailerzit': 'trailercreepy.m4v',
      'trailerzitten': 'trailercreepy.m4v',
      'trailertop3': 'trailercreepy.m4v',
      'trailerkrakende': 'trailercreepy.m4v',
      'trailertop10': 'trailercreepy.m4v',
      'trailerfinale': 'trailercreepy.m4v',
      'super': 'RankingSuperfoods.m4v',
      'flirt': 'RankingFlirt.m4v',
      'houseparty': 'RankingHouseparty.m4v',
      'socials': 'RankingSocials.m4v',
      'kleding': 'RankingKleding.m4v',
      'all-in': 'All-In.m4v',
      'sauna': 'RankingSauna.m4v',
      'collega': 'RankingCollega.m4v',
      'billen': 'RankingBillen.m4v',
      'gat': 'RankingGat.m4v',
      'teveel': 'RankingDrink.m4v',
      // Legacy to Halloween mappings:
      'verliefd': 'dracula.webp',
      'verliefd.webp': 'dracula.webp',
      'schoonzoon': 'frankenstein.webp',
      'schoonzoon.webp': 'frankenstein.webp',
      'andes': 'zombie.webp',
      'andes.webp': 'zombie.webp',
      'kinderen': 'witch.webp',
      'kinderen.webp': 'witch.webp',
      'crypto': 'mummy.webp',
      'crypto.webp': 'mummy.webp',
      'cry': 'skeleton.webp',
      'cry.webp': 'skeleton.webp',
      'only': 'werewolf.webp',
      'only.webp': 'werewolf.webp',
      'geheim': 'ghost.webp',
      'geheim.webp': 'ghost.webp',
      'parenclub': 'sinister-man.webp',
      'parenclub.webp': 'sinister-man.webp',
      'pukkel': 'hannibal.webp',
      'pukkel.webp': 'hannibal.webp',
      'right': 'always-right.webp',
      'right.webp': 'always-right.webp',
      'plaatje': 'photoshoot.webp',
      'plaatje.webp': 'photoshoot.webp',
      '40dagen': '40-days.webp',
      '40dagen.webp': '40-days.webp',
      'echt': 'trump-pumpkin.webp',
      'echt.webp': 'trump-pumpkin.webp',
      'selfie.webp': 'selfie-monster.webp',
      'socials.webp': 'socials-zombie.webp',
      'verlies': 'speeding-ticket.webp',
      'verlies.webp': 'speeding-ticket.webp',
      'end.m4v': 'trailercreepy.m4v',
      'end.webp': 'end_card_qr.webp',
      'bedriegelijk.webp': 'betoverd.jpeg',
      'beschermend.webp': 'elegant.jpeg',
      'creatief.webp': 'gentle.jpeg',
      'dapper.webp': 'muzikaal.jpeg',
      'doorzetter.webp': 'mystiek.jpeg',
      'sinister.webp': 'ondeugend.jpeg',
      'vreugdevol.webp': 'vrolijk.jpeg',
      'wreed.webp': 'wijs.jpeg',
    };

    if (aliasMap[clean.toLowerCase()]) {
      clean = aliasMap[clean.toLowerCase()];
    }

    const webpName = clean.replace(/\.(png|jpe?g)$/i, '.webp');
    const lower = webpName.toLowerCase();

    const top3HalloweenFiles = ['dracula.webp', 'einstein.webp', 'frankenstein.webp', 'ghost.webp', 'mummy.webp', 'sinister-man.webp', 'skeleton.webp', 'werewolf.webp', 'witch.webp', 'zombie.webp'];
    const top10HalloweenFiles = ['40-days.webp', 'always-right.webp', 'hannibal.webp', 'inlaw.webp', 'photoshoot.webp', 'selfie-monster.webp', 'socials-zombie.webp', 'speeding-ticket.webp', 'temptation.webp', 'trump-pumpkin.webp'];
    const endHalloweenFiles = ['betoverd.jpeg', 'betoverd.webp', 'elegant.jpeg', 'elegant.webp', 'gentle.jpeg', 'gentle.webp', 'muzikaal.jpeg', 'muzikaal.webp', 'mystiek.jpeg', 'mystiek.webp', 'ondeugend.jpeg', 'ondeugend.webp', 'vrolijk.jpeg', 'vrolijk.webp', 'wijs.jpeg', 'wijs.webp'];
    const trailers = ['trailerzitten.mp4', 'trailertop3.mp4', 'top3.mp4', 'krakendekarakters.mp4', 'top10.mp4', 'guiltypleasure.mp4', 'trailercreepy.m4v'];

    if (top3HalloweenFiles.includes(lower)) {
      return `/Halloween/Images/Top3/${webpName}`;
    }
    if (top10HalloweenFiles.includes(lower)) {
      return `/Halloween/Images/Top10/${webpName}`;
    }
    if (endHalloweenFiles.includes(clean.toLowerCase())) {
      return `/Halloween/Images/Finale/${clean}`;
    }
    if (trailers.includes(clean.toLowerCase())) {
      return `/Halloween/Video/trailercreepy.m4v`;
    }

    const questionVideos = ["RankingNaam.mp4", "RankingKreet.mp4", "RankingSelfie.mp4", "RankingSuperfoods.m4v", "RankingFlirt.m4v", "RankingHouseparty.m4v", "RankingSocials.m4v", "RankingKleding.m4v", "All-In.m4v", "RankingSauna.m4v", "RankingCollega.m4v", "RankingBillen.m4v", "RankingGat.m4v", "RankingDrink.m4v"];
    const questionVideo = questionVideos.find((name) => name.toLowerCase() === clean.toLowerCase());
    if (questionVideo) return `/Halloween/Video/${questionVideo}`;

    const top3Files = ['andes.webp', 'crypto.webp', 'cry.webp', 'geheim.webp', 'kinderen.webp', 'only.webp', 'parenclub.webp', 'schoonzoon.webp', 'verliefd.webp'];
    const top10Files = ['40dagen.webp', 'echt.webp', 'plaatje.webp', 'pukkel.webp', 'right.webp', 'selfie.webp', 'socials.webp', 'verlies.webp'];
    const endFiles = ['end.m4v', 'end.webp', 'bedriegelijk.webp', 'beschermend.webp', 'creatief.webp', 'dapper.webp', 'doorzetter.webp', 'sinister.webp', 'vreugdevol.webp', 'wreed.webp'];

    if (top3Files.includes(lower)) {
      return `/pics/Top3/${webpName}`;
    }
    if (top10Files.includes(lower)) {
      return `/pics/Top10/${webpName}`;
    }
    if (endFiles.includes(lower)) {
      return `/pics/End/${clean}`;
    }
    if (trailers.includes(clean.toLowerCase())) {
      return `/Halloween/Video/trailercreepy.m4v`;
    }

    return `/pics/${encodeURIComponent(clean)}`;
}
