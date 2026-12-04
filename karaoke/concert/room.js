// Signing in to the database that BeatsWall Concert rooms live in.

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Could not load ' + src));
    document.head.appendChild(s);
  });
}

export async function connect() {
  const config = window.KARAOKE_CONFIG?.firebase;
  if (!config) throw new Error('This site has no Firebase settings yet.');
  const base = 'https://www.gstatic.com/firebasejs/10.12.2/';
  await loadScript(base + 'firebase-app-compat.js');
  await Promise.all([loadScript(base + 'firebase-auth-compat.js'), loadScript(base + 'firebase-database-compat.js')]);
  if (!firebase.apps.length) {
    firebase.initializeApp(config);
    // ?emulator on a local server talks to the Firebase emulators instead of the live project.
    if (['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('emulator')) {
      firebase.auth().useEmulator('http://127.0.0.1:9099');
      firebase.database().useEmulator('127.0.0.1', 9000);
    }
  }
  const uid = (await firebase.auth().signInAnonymously()).user.uid;
  return { db: firebase.database(), uid };
}
