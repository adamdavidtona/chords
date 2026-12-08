// Firebase backend for Half Step: email logins, admin/member roles, songs and setlists in Firestore.
const V = '13.4.0';
const { initializeApp, deleteApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
const A = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`);
const F = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`);

let app, auth, db, config;

export function init(cfg) {
  config = cfg;
  app = initializeApp(cfg);
  auth = A.getAuth(app);
  try {
    db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  } catch (e) {
    db = F.getFirestore(app);
  }
  if (cfg.emulator) { A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); F.connectFirestoreEmulator(db, '127.0.0.1', 8080); }
}

export const onAuth = (cb) => A.onAuthStateChanged(auth, cb);
export const signIn = (email, pw) => A.signInWithEmailAndPassword(auth, email.trim(), pw);
export const signOut = () => A.signOut(auth);
export const resetPassword = (email) => A.sendPasswordResetEmail(auth, email.trim());
export async function changePassword(oldPw, newPw) {
  const u = auth.currentUser;
  await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, oldPw));
  await A.updatePassword(u, newPw);
}

// Is there an owner yet? (first-run setup)
export async function hasOwner() {
  try { return (await F.getDoc(F.doc(db, 'meta', 'owner'))).exists(); } catch (e) { return true; }
}
// First run: create the owner's login and mark them admin, in one go.
export async function createOwner(name, email, pw) {
  const cred = await A.createUserWithEmailAndPassword(auth, email.trim(), pw);
  const uid = cred.user.uid;
  const b = F.writeBatch(db);
  b.set(F.doc(db, 'meta', 'owner'), { uid });
  b.set(F.doc(db, 'users', uid), { name: name.trim(), email: email.trim().toLowerCase(), role: 'admin', createdAt: new Date().toISOString() });
  await b.commit();
  return uid;
}
// Admin adds a person: make their login with a second app instance so the admin stays signed in.
export async function createUser(name, email, pw, role) {
  const second = initializeApp(config, 'add-user-' + Date.now());
  try {
    const a2 = A.getAuth(second);
    if (config.emulator) A.connectAuthEmulator(a2, 'http://127.0.0.1:9099', { disableWarnings: true });
    const cred = await A.createUserWithEmailAndPassword(a2, email.trim(), pw);
    const uid = cred.user.uid;
    await A.signOut(a2);
    await F.setDoc(F.doc(db, 'users', uid), { name: name.trim(), email: email.trim().toLowerCase(), role, createdAt: new Date().toISOString() });
    return uid;
  } finally {
    deleteApp(second).catch(() => { });
  }
}
export const setRole = (uid, role) => F.updateDoc(F.doc(db, 'users', uid), { role });
export const removeUser = (uid) => F.deleteDoc(F.doc(db, 'users', uid));
export const myProfile = (uid, cb, err) => F.onSnapshot(F.doc(db, 'users', uid), { includeMetadataChanges: true }, (s) => { if (s.metadata.hasPendingWrites) return; cb(s.exists() ? s.data() : null, s.metadata.fromCache); }, err);
export const watchUsers = (cb, err) => F.onSnapshot(F.collection(db, 'users'), (s) => cb(s.docs.map((d) => Object.assign({ id: d.id }, d.data()))), err);

const rows = (s) => s.docs.map((d) => Object.assign({ id: d.id }, d.data()));
export const watchSongs = (cb, err) => F.onSnapshot(F.collection(db, 'songs'), { includeMetadataChanges: false }, (s) => cb(rows(s), s.metadata.fromCache), err);
export function watchSets(uid, cb, err) {
  let shared = [], mine = [];
  const emit = () => { const m = new Map(); shared.concat(mine).forEach((x) => m.set(x.id, x)); cb([...m.values()]); };
  const u1 = F.onSnapshot(F.query(F.collection(db, 'setlists'), F.where('shared', '==', true)), (s) => { shared = rows(s); emit(); }, err);
  const u2 = F.onSnapshot(F.query(F.collection(db, 'setlists'), F.where('owner', '==', uid)), (s) => { mine = rows(s); emit(); }, err);
  return () => { u1(); u2(); };
}
export async function write(col, id, data) {
  const ref = id ? F.doc(db, col, id) : F.doc(F.collection(db, col));
  await F.setDoc(ref, data);
  return ref.id;
}
// Add many documents at once (used by the admin song import). onStep(doneSoFar) after each batch.
export async function writeMany(col, rows, onStep) {
  let done = 0;
  for (let i = 0; i < rows.length; i += 200) {
    const batch = F.writeBatch(db);
    rows.slice(i, i + 200).forEach((r) => batch.set(F.doc(F.collection(db, col)), r));
    await batch.commit();
    done += Math.min(200, rows.length - i);
    if (onStep) onStep(done);
  }
  return done;
}
// Update many existing documents at once: rows = [{id, data}]
export async function setMany(col, rows, onStep) {
  let done = 0;
  for (let i = 0; i < rows.length; i += 200) {
    const batch = F.writeBatch(db);
    rows.slice(i, i + 200).forEach((r) => batch.set(F.doc(db, col, r.id), r.data));
    await batch.commit();
    done += Math.min(200, rows.length - i);
    if (onStep) onStep(done);
  }
  return done;
}
export const remove = (col, id) => F.deleteDoc(F.doc(db, col, id));
