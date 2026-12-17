// Phone-only behavior, loaded after the shared UI script.
Object.assign(ERRORS, {
  SELF_UNKNOWN: ['We didn’t stop anything, to be safe.', 'We couldn’t tell which device is this phone, and you could lock yourself out. Check that this phone is on your home WiFi and gets its address automatically, then try again.'],
});

// Dark mode and Sign out live in Settings; the bottom bar is for the four sections.
{
  const box = document.createElement('div');
  box.className = 'card list';
  const theme = $('.theme-row'), out = $('#signOut');
  theme.classList.add('item');
  out.className = 'btn';
  box.append(theme);
  $('[data-panel=settings]').append(box, out);
}

actions.backup = async () => {
  try {
    const text = JSON.stringify(await api('/api/backup'), null, 2);
    const { saved } = await Capacitor.Plugins.RouterNet.saveFile({ name: 'yfi-control-names.json', text });
    if (saved) toast('Your device names are saved.');
  } catch (e) { toastError({ code: 'SAVE_FAILED', message: e.message }); }
};

const AppPlugin = Capacitor.Plugins.App;
AppPlugin.addListener('backButton', () => {
  if ($('#dlg').open) return $('#dlg').close();
  if (selected) {
    if (renaming) { renaming = false; return renderDetails(); }
    return closeDetails();
  }
  if (!$('#appView').hidden && view !== 'devices') return go('devices');
  AppPlugin.minimizeApp();
});
// Coming back to the app: show the current state right away.
AppPlugin.addListener('resume', () => {
  if ($('#appView').hidden) { if (!$('#passInput').value) boot(); }
  else if (view === 'devices' && !busy.size) loadDevices();
});
