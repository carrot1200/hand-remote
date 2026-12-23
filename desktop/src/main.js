// Starts the app. What must happen before Electron is ready goes here; everything else is in app.js.
import { app, protocol } from 'electron';
if (process.env.HR_DATA) app.setPath('userData', process.env.HR_DATA);
if (!app.requestSingleInstanceLock()) app.exit();
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
// One unexpected error shouldn't put a box in your face or stop the rest.
process.on('uncaughtException', e => console.error(e)); process.on('unhandledRejection', e => console.error(e));
app.whenReady().then(() => import('./app.js')).catch(e => { console.error(e); app.exit(1); });
