// Zentrale Einstellungen des Lootlaunchers.
module.exports = {
  minecraftVersion: '1.21.11',
  javaMajor: 21,

  server: { name: 'OPSUCHT', address: 'opsucht.net' },

  // Loothub+ wird aus den GitHub-Releases dieses Repos geladen.
  loothubRepo: 'Kaledoss/Loothub-',

  // Microsoft-Login:
  // null = Standard von msmc (nur für den Prototyp).
  // Für eine Veröffentlichung eigene Azure-App eintragen, sobald die
  // Minecraft-API-Freigabe (aka.ms/mce-reviewappid) erteilt ist:
  // { client_id: '…', redirect: 'http://localhost', prompt: 'select_account' }
  azureApp: null,

  defaultRamMb: 4096,
};
