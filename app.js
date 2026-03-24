import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getDatabase, ref, push, onChildAdded, set, onValue, get, query, orderByChild, equalTo } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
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

// --- Global Functions (Top Level) ---

function showToast(message, bgColor = "#333") {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.innerText = message;
    toast.style.backgroundColor = bgColor;
    toast.className = "toast show";
    setTimeout(() => { toast.className = toast.className.replace("show", ""); }, 3000);
}

window.openChatRoom = (id, title) => {
    document.getElementById('dashboard-container').style.display = "none";
    document.getElementById('chat-container').style.display = "flex";
    document.getElementById('chat-title').innerText = title;
};

window.backToDashboard = () => {
    document.getElementById('chat-container').style.display = "none";
    document.getElementById('dashboard-container').style.display = "flex";
};

// --- Auth State ---

onAuthStateChanged(auth, (u) => {
    if (u) {
        document.getElementById('auth-container').style.display = "none";
        document.getElementById('dashboard-container').style.display = "flex";
        loadFriends(u.uid);
    } else {
        document.getElementById('auth-container').style.display = "flex";
        document.getElementById('dashboard-container').style.display = "none";
    }
});

// --- Friend Logic ---

function loadFriends(uid) {
    onValue(ref(db, `friends/${uid}`), (snap) => {
        const list = document.getElementById('friend-list');
        list.innerHTML = '';
        snap.forEach(child => {
            const f = child.val();
            const div = document.createElement('div');
            div.className = 'chat-item';
            div.innerHTML = `<div class="avatar-img">${f.username[0].toUpperCase()}</div><div class="user-info"><b>${f.username}</b></div>`;
            div.onclick = () => openChatRoom(child.key, f.username);
            list.appendChild(div);
        });
    });
}

// Search & Add Friend (Merged & Cleaned)
document.getElementById('search-btn').onclick = async () => {
    const name = document.getElementById('search-input').value.trim();
    if (!name) return showToast("Please enter a name");

    try {
        const q = query(ref(db, 'users'), orderByChild('username'), equalTo(name));
        const snap = await get(q);
        
        if (snap.exists()) {
            const uid = Object.keys(snap.val())[0];
            if (uid === auth.currentUser.uid) {
                showToast("You cannot add yourself!", "#f39c12");
                return;
            }
            await set(ref(db, `friends/${auth.currentUser.uid}/${uid}`), snap.val()[uid]);
            showToast("Engineer Added Successfully!", "#2ecc71");
            document.getElementById('search-input').value = ""; // clear input
        } else {
            showToast("User not found!", "#e74c3c"); 
        }
    } catch (err) {
        console.error(err);
        showToast("Error searching user", "#c0392b");
    }
};

// --- Login/Logout/Signup ---

document.getElementById('login-btn').onclick = () => {
    const e = document.getElementById('email-input').value;
    const p = document.getElementById('pass-input').value;
    signInWithEmailAndPassword(auth, e, p).catch(err => showToast(err.message, "#e74c3c"));
};

document.getElementById('logout-btn').onclick = () => signOut(auth);

document.getElementById('open-signup').onclick = () => document.getElementById('signup-modal').style.display = 'block';

document.getElementById('signup-confirm-btn').onclick = () => {
    const e = document.getElementById('signup-email').value, 
          p = document.getElementById('signup-pass').value, 
          u = document.getElementById('signup-username').value;
    
    createUserWithEmailAndPassword(auth, e, p).then(r => {
        updateProfile(r.user, { displayName: u });
        set(ref(db, 'users/' + r.user.uid), { username: u, email: e });
        document.getElementById('signup-modal').style.display = 'none';
        showToast("Account Created!", "#2ecc71");
    }).catch(err => showToast(err.message, "#e74c3c"));
};

// --- Video Call Logic ---

document.getElementById('call-btn').onclick = async () => {
    document.getElementById('video-grid').style.display = "grid";
    await client.join(AGORA_APP_ID, "main-room", null);
    localTracks.audioTrack = await AgoraRTC.createMicrophoneAudioTrack();
    localTracks.videoTrack = await AgoraRTC.createCameraVideoTrack();
    localTracks.videoTrack.play("local-player");
    await client.publish([localTracks.audioTrack, localTracks.videoTrack]);
};

document.getElementById('leave-btn').onclick = async () => {
    for(let t in localTracks) if(localTracks[t]) { localTracks[t].stop(); localTracks[t].close(); }
    await client.leave();
    document.getElementById('video-grid').style.display = "none";
};

client.on("user-published", async (u, m) => {
    await client.subscribe(u, m);
    if(m === "video") u.videoTrack.play("remote-playerlist");
});

const ringtone = document.getElementById('ringtone');

// ၁။ ဖုန်းလာနေတာကို စောင့်ကြည့်တဲ့ Function (Top Level မှာ ထားပါ)
function listenForIncomingCalls() {
    const callRef = ref(db, `calls/${auth.currentUser.uid}`);
    onValue(callRef, (snap) => {
        const data = snap.val();
        if (data && data.status === "ringing") {
            // ဖုန်းမြည်လာပြီ!
            document.getElementById('incoming-call-modal').style.display = "block";
            document.getElementById('caller-name').innerText = data.callerName;
            ringtone.play().catch(e => console.log("Interaction needed for audio"));
            
            // Accept လုပ်တဲ့အခါ
            document.getElementById('accept-btn').onclick = () => {
                stopRingtone();
                joinUniqueChannel(data.channelName);
                set(ref(db, `calls/${auth.currentUser.uid}`), { status: "connected" });
                document.getElementById('incoming-call-modal').style.display = "none";
            };

            // Decline လုပ်တဲ့အခါ
            document.getElementById('decline-btn').onclick = () => {
                stopRingtone();
                set(ref(db, `calls/${auth.currentUser.uid}`), null);
                document.getElementById('incoming-call-modal').style.display = "none";
            };
        } else if (!data) {
            // တစ်ဖက်လူက ဖုန်းပြန်ချလိုက်ရင် Modal ပိတ်မယ်
            document.getElementById('incoming-call-modal').style.display = "none";
            stopRingtone();
        }
    });
}

function stopRingtone() {
    ringtone.pause();
    ringtone.currentTime = 0;
}

// ၂။ Agora ကို Join တဲ့ Function (Reuse လုပ်ဖို့ သီးသန့်ထုတ်ထားတာပါ)
async function joinUniqueChannel(channelName) {
    document.getElementById('video-grid').style.display = "grid";
    try {
        await client.join(AGORA_APP_ID, channelName, null);
        if (!localTracks.audioTrack) {
            localTracks.audioTrack = await AgoraRTC.createMicrophoneAudioTrack();
            localTracks.videoTrack = await AgoraRTC.createCameraVideoTrack();
        }
        localTracks.videoTrack.play("local-player");
        await client.publish([localTracks.audioTrack, localTracks.videoTrack]);
    } catch (err) {
        showToast("Call Connection Error", "#e74c3c");
    }
}

// ၃။ Auth State ပြောင်းတဲ့အခါ Listen စလုပ်မယ်
onAuthStateChanged(auth, (u) => {
    if (u) {
        document.getElementById('auth-container').style.display = "none";
        document.getElementById('dashboard-container').style.display = "flex";
        loadFriends(u.uid);
        listenForIncomingCalls(); // ဒီမှာ စပြီး နားထောင်မယ်
    } else {
        document.getElementById('auth-container').style.display = "flex";
        document.getElementById('dashboard-container').style.display = "none";
    }
});

// ၁။ Unique Room Name ထုတ်ပေးမယ့် Function (Top Level မှာ ထားပါ)
function getUniqueChannelName(uid1, uid2) {
    return [uid1, uid2].sort().join('_');
}

let currentCallPartnerId = null; // လက်ရှိ ဖုန်းပြောနေတဲ့သူရဲ့ ID ကို သိမ်းဖို့

// ၂။ Chat Room ဖွင့်တဲ့အခါ Partner ID ကို မှတ်ထားမယ်
window.openChatRoom = (partnerId, title) => {
    currentCallPartnerId = partnerId; // ဒီမှာ ID ကို သိမ်းလိုက်ပြီ
    document.getElementById('dashboard-container').style.display = "none";
    document.getElementById('chat-container').style.display = "flex";
    document.getElementById('chat-title').innerText = title;
    // အရင်က chat message တွေ load လုပ်တဲ့ logic ဒီမှာ ဆက်ရေးနိုင်ပါတယ်
};

// ၃။ Video Call ခလုတ်နှိပ်တဲ့အခါ Unique Channel နဲ့ Join မယ်
document.getElementById('call-btn').onclick = async () => {
    if (!currentCallPartnerId) return showToast("No partner selected!");

    // Unique ID ထုတ်မယ် (ဥပမာ: userA_userB)
    const uniqueChannel = getUniqueChannelName(auth.currentUser.uid, currentCallPartnerId);
    
    document.getElementById('video-grid').style.display = "grid";
    
    try {
        // Agora ကို Unique Channel နဲ့ Join မယ်
        await client.join(AGORA_APP_ID, uniqueChannel, null);
        
        if (!localTracks.audioTrack) {
            localTracks.audioTrack = await AgoraRTC.createMicrophoneAudioTrack();
            localTracks.videoTrack = await AgoraRTC.createCameraVideoTrack();
        }
        
        localTracks.videoTrack.play("local-player");
        await client.publish([localTracks.audioTrack, localTracks.videoTrack]);
        
        showToast("Calling in Private Room...", "#2ecc71");
        
        // Firebase မှာ Call Notification ပို့တဲ့ Logic (Optional - တစ်ဖက်လူ သိအောင်)
        set(ref(db, `calls/${currentCallPartnerId}`), {
            callerName: auth.currentUser.displayName || "Engineer",
            channelName: uniqueChannel,
            status: "ringing"
        });

    } catch (err) {
        console.error(err);
        showToast("Call failed to start", "#e74c3c");
    }
};

// ၄။ ဖုန်းချတဲ့အခါ Firebase က data ကိုပါ ဖျက်ပေးမယ်
document.getElementById('leave-btn').onclick = async () => {
    for(let t in localTracks) {
        if(localTracks[t]) {
            localTracks[t].stop();
            localTracks[t].close();
            localTracks[t] = null;
        }
    }
    await client.leave();
    
    // Call Status ကို ပိတ်လိုက်မယ်
    if (currentCallPartnerId) {
        set(ref(db, `calls/${currentCallPartnerId}`), null);
    }
    
    document.getElementById('video-grid').style.display = "none";
    showToast("Call Ended", "#333");
};