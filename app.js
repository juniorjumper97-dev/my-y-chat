import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getDatabase, ref, set, onValue, get, query, orderByChild, equalTo } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut, updateProfile } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

const firebaseConfig = {
    apiKey: "AIzaSyDzZIKwD6IKLGhVySbJQs78hIlNg3NqX5g",
    authDomain: "my-chat-talker.firebaseapp.com",
    databaseURL: "https://my-chat-talker-default-rtdb.firebaseio.com",
    projectId: "my-chat-talker",
    storageBucket: "my-chat-talker.firebasestorage.app",
    messagingSenderId: "1064870549483",
    appId: "1:1064870549483:web:e9a2ec1d877a8c48ed2bae"
};

const AGORA_APP_ID = "e32c4c74eff645f9b106173f3fbf85f1"; 
const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const auth = getAuth(app);
const client = AgoraRTC.createClient({ mode: "rtc", codec: "vp8" });
let localTracks = { videoTrack: null, audioTrack: null };
let currentCallPartnerId = null;
const ringtone = document.getElementById('ringtone');

// --- Helper Functions ---
function showToast(message, bgColor = "#333") {
    const toast = document.getElementById("toast");
    toast.innerText = message;
    toast.style.backgroundColor = bgColor;
    toast.classList.add("show");
    setTimeout(() => { toast.classList.remove("show"); }, 3000);
}

// --- Auth State Control ---
onAuthStateChanged(auth, (u) => {
    const authUI = document.getElementById('auth-container');
    const dashUI = document.getElementById('dashboard-container');
    if (u) {
        authUI.style.display = "none";
        dashUI.style.display = "flex";
        loadFriends(u.uid);
        listenForRequests(u.uid);
        listenForIncomingCalls();
    } else {
        authUI.style.display = "flex";
        dashUI.style.display = "none";
    }
});

// --- Profile Logic ---
window.editProfileName = function() {
    document.getElementById('new-name-input').value = document.getElementById('display-name').innerText;
    document.getElementById('edit-name-modal').style.display = 'flex';
};

window.closeEditNameModal = () => document.getElementById('edit-name-modal').style.display = 'none';

document.getElementById('save-name-btn').onclick = async function() {
    const newName = document.getElementById('new-name-input').value.trim();
    const user = auth.currentUser;
    if (newName && user) {
        try {
            await updateProfile(user, { displayName: newName });
            await set(ref(db, 'users/' + user.uid), { username: newName, email: user.email });
            await set(ref(db, `friends/${user.uid}/${user.uid}`), { username: newName });
            
            document.getElementById('display-name').innerText = newName;
            document.getElementById('profile-avatar').innerText = newName[0].toUpperCase();
            showToast("Profile Updated!", "#2ecc71");
            closeEditNameModal();
            loadFriends(user.uid);
        } catch (e) { showToast("Update Failed", "#e74c3c"); }
    }
};

document.getElementById('open-profile-btn').onclick = openProfile;
document.getElementById('logout-btn-nav').onclick = openProfile;

function openProfile() {
    const user = auth.currentUser;
    if (user) {
        document.getElementById('display-name').innerText = user.displayName || "Engineer";
        document.getElementById('display-email').innerText = user.email;
        document.getElementById('profile-avatar').innerText = (user.displayName ? user.displayName[0].toUpperCase() : "E");
        document.getElementById('profile-modal').style.display = 'flex';
    }
}

document.getElementById('logout-confirm-btn').onclick = () => {
    if(confirm("Logout from Y Chat?")) {
        signOut(auth).then(() => document.getElementById('profile-modal').style.display = 'none');
    }
};

// --- Friend Request & Search ---
document.getElementById('search-btn').onclick = async () => {
    const name = document.getElementById('search-input').value.trim();
    if (!name) return;
    const q = query(ref(db, 'users'), orderByChild('username'), equalTo(name));
    const snap = await get(q);
    if (snap.exists()) {
        const targetUid = Object.keys(snap.val())[0];
        if (targetUid === auth.currentUser.uid) return showToast("That's you!", "#f39c12");
        await set(ref(db, `requests/${targetUid}/${auth.currentUser.uid}`), {
            fromName: auth.currentUser.displayName || "Engineer",
            status: "pending"
        });
        showToast("Request Sent!", "#2ecc71");
    } else { showToast("Not found", "#e74c3c"); }
};

function listenForRequests(uid) {
    onValue(ref(db, `requests/${uid}`), (snap) => {
        const area = document.getElementById('request-area');
        area.innerHTML = '';
        let hasReq = false;
        snap.forEach(child => {
            const req = child.val();
            if(req.status === "pending") {
                hasReq = true;
                const div = document.createElement('div');
                div.className = 'chat-item';
                div.innerHTML = `
                    <div class="avatar-img" style="background:#00d2ff;">${req.fromName[0]}</div>
                    <div class="user-info" style="flex:1;"><b>${req.fromName}</b><p>Sent a request</p></div>
                    <button onclick="acceptFriend('${child.key}', '${req.fromName}')" style="background:#2ecc71; color:white; border:none; padding:8px; border-radius:5px;"><i class="fas fa-check"></i></button>
                `;
                area.appendChild(div);
            }
        });
        area.style.display = hasReq ? "block" : "none";
    });
}

window.acceptFriend = async (friendId, friendName) => {
    const myUid = auth.currentUser.uid;
    const myName = auth.currentUser.displayName || "Engineer";
    await set(ref(db, `friends/${myUid}/${friendId}`), { username: friendName });
    await set(ref(db, `friends/${friendId}/${myUid}`), { username: myName });
    await set(ref(db, `requests/${myUid}/${friendId}`), null);
    showToast("Now Friends!");
};

function loadFriends(uid) {
    onValue(ref(db, `friends/${uid}`), (snap) => {
        const list = document.getElementById('friend-list');
        list.innerHTML = '';
        snap.forEach(child => {
            if(child.key === uid) return; // Skip self
            const f = child.val();
            const div = document.createElement('div');
            div.className = 'chat-item';
            div.innerHTML = `<div class="avatar-img">${f.username[0]}</div><div class="user-info"><b>${f.username}</b></div>`;
            div.onclick = () => openChatRoom(child.key, f.username);
            list.appendChild(div);
        });
    });
}

// --- Video Call Logic ---
window.openChatRoom = (id, title) => {
    currentCallPartnerId = id;
    document.getElementById('dashboard-container').style.display = "none";
    document.getElementById('chat-container').style.display = "flex";
    document.getElementById('chat-title').innerText = title;
};

window.backToDashboard = () => {
    document.getElementById('chat-container').style.display = "none";
    document.getElementById('dashboard-container').style.display = "flex";
};

document.getElementById('call-btn').onclick = async () => {
    if (!currentCallPartnerId) return showToast("Select contact");
    const channel = [auth.currentUser.uid, currentCallPartnerId].sort().join('_');
    set(ref(db, `calls/${currentCallPartnerId}`), { callerName: auth.currentUser.displayName, channelName: channel, status: "ringing" });
    await joinAgora(channel);
};

async function joinAgora(channel) {
    document.getElementById('video-grid').style.display = "grid";
    await client.join(AGORA_APP_ID, channel, null);
    localTracks.audioTrack = await AgoraRTC.createMicrophoneAudioTrack();
    localTracks.videoTrack = await AgoraRTC.createCameraVideoTrack();
    localTracks.videoTrack.play("local-player");
    await client.publish([localTracks.audioTrack, localTracks.videoTrack]);
}

document.getElementById('leave-btn').onclick = async () => {
    for(let t in localTracks) if(localTracks[t]) { localTracks[t].stop(); localTracks[t].close(); }
    await client.leave();
    if(currentCallPartnerId) set(ref(db, `calls/${currentCallPartnerId}`), null);
    document.getElementById('video-grid').style.display = "none";
};

client.on("user-published", async (u, m) => {
    await client.subscribe(u, m);
    if(m === "video") u.videoTrack.play("remote-playerlist");
});

function listenForIncomingCalls() {
    onValue(ref(db, `calls/${auth.currentUser.uid}`), (snap) => {
        const data = snap.val();
        if (data && data.status === "ringing") {
            document.getElementById('incoming-call-modal').style.display = "flex";
            document.getElementById('caller-name').innerText = data.callerName;
            ringtone.play().catch(() => {});
            document.getElementById('accept-btn').onclick = () => {
                ringtone.pause();
                joinAgora(data.channelName);
                document.getElementById('incoming-call-modal').style.display = "none";
            };
            document.getElementById('decline-btn').onclick = () => {
                ringtone.pause();
                set(ref(db, `calls/${auth.currentUser.uid}`), null);
                document.getElementById('incoming-call-modal').style.display = "none";
            };
        } else {
            document.getElementById('incoming-call-modal').style.display = "none";
            ringtone.pause();
        }
    });
}

// --- Auth Actions ---
document.getElementById('login-btn').onclick = () => {
    const e = document.getElementById('email-input').value, p = document.getElementById('pass-input').value;
    signInWithEmailAndPassword(auth, e, p).catch(() => showToast("Login Failed", "#e74c3c"));
};

document.getElementById('open-signup').onclick = () => document.getElementById('signup-modal').style.display = 'flex';

document.getElementById('signup-confirm-btn').onclick = () => {
    const e = document.getElementById('signup-email').value, p = document.getElementById('signup-pass').value, u = document.getElementById('signup-username').value;
    createUserWithEmailAndPassword(auth, e, p).then(async r => {
        await updateProfile(r.user, { displayName: u });
        await set(ref(db, 'users/' + r.user.uid), { username: u, email: e });
        document.getElementById('signup-modal').style.display = 'none';
    }).catch(err => showToast(err.message, "#e74c3c"));
};
