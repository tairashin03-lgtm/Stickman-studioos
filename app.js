const $ = (selector) => document.querySelector(selector);
const canvas = $('#stage');
const ctx = canvas.getContext('2d');
const stageWrap = $('.stage-wrap');
const state = {
  ratio: 'portrait',
  color: '#24242b',
  current: 0,
  scenes: [{ caption: 'A tiny stickman has a big idea.', backdrop: 'park', action: 'wave' }],
  narration: '',
};
let voiceBlob = null;
let voiceUrl = '';
let voiceArchiveName = 'voiceover.webm';
let microphone = null;
let voiceRecorder = null;
let voiceChunks = [];
let recordStarted = 0;
let recordTimer = null;
let previewFrame = 0;
let previewStarted = 0;
let toastTimer;

restoreProject();
renderSceneList();
loadScene(0);
drawFrame(0, 0);
updateStageCaption();

$('#ratio').addEventListener('change', (event) => {
  state.ratio = event.target.value;
  stageWrap.classList.toggle('landscape', state.ratio === 'landscape');
  canvas.width = state.ratio === 'portrait' ? 720 : 1280;
  canvas.height = state.ratio === 'portrait' ? 1280 : 720;
  drawFrame(0, 0);
  saveProject();
});

$('#scene-caption').addEventListener('input', (event) => {
  currentScene().caption = event.target.value;
  renderSceneList();
  updateStageCaption();
  drawFrame(0, 0);
  saveProject();
});

$('#backdrop').addEventListener('change', (event) => {
  currentScene().backdrop = event.target.value;
  renderSceneList();
  drawFrame(0, 0);
  saveProject();
});

$('#action').addEventListener('change', (event) => {
  currentScene().action = event.target.value;
  drawFrame(0, 0);
  saveProject();
});

$('#add-scene').addEventListener('click', () => {
  if (state.scenes.length >= 12) return showToast('Keep a project to 12 scenes for a smooth phone export.');
  const previous = currentScene();
  state.scenes.push({ caption: '', backdrop: previous.backdrop, action: 'walk' });
  state.current = state.scenes.length - 1;
  renderSceneList();
  loadScene(state.current);
  $('#scene-caption').focus();
  saveProject();
});

$('#delete-scene').addEventListener('click', () => {
  if (state.scenes.length === 1) {
    state.scenes[0] = { caption: '', backdrop: 'park', action: 'wave' };
    state.current = 0;
  } else {
    state.scenes.splice(state.current, 1);
    state.current = Math.min(state.current, state.scenes.length - 1);
  }
  renderSceneList();
  loadScene(state.current);
  saveProject();
});

$('#narration').addEventListener('input', (event) => {
  state.narration = event.target.value;
  saveProject();
});

document.querySelectorAll('.swatch').forEach((button) => button.addEventListener('click', () => setColor(button.dataset.color)));
$('#ink').addEventListener('input', (event) => setColor(event.target.value));

$('#play-button').addEventListener('click', () => {
  if (previewFrame) {
    cancelAnimationFrame(previewFrame);
    previewFrame = 0;
    $('#play-button').innerHTML = '<span>▶</span> Preview video';
    $('#stage-start').hidden = true;
    drawFrame(0, 0);
    return;
  }
  if (!state.scenes.some((scene) => scene.caption.trim()) && !state.narration.trim()) {
    showToast('Add a scene caption or voiceover script to start.');
    return;
  }
  previewStarted = performance.now();
  $('#play-button').innerHTML = '<span>■</span> Stop preview';
  $('#stage-start').hidden = true;
  if (voiceUrl) {
    $('#voice-preview').currentTime = 0;
    $('#voice-preview').play().catch(() => {});
  }
  animatePreview();
});

$('#record-button').addEventListener('click', () => {
  if (voiceRecorder?.state === 'recording') {
    voiceRecorder.stop();
    return;
  }
  startVoiceRecording();
});

$('#import-voice').addEventListener('click', () => $('#voice-file').click());
$('#voice-file').addEventListener('change', (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('audio/') && !/\.(wav|mp3|m4a|aac|ogg|webm)$/i.test(file.name)) {
    showToast('Choose an audio file exported from VoiceStudio.');
    event.target.value = '';
    return;
  }
  voiceBlob = file;
  voiceArchiveName = `voiceover${safeAudioExtension(file.name, file.type)}`;
  if (voiceUrl) URL.revokeObjectURL(voiceUrl);
  voiceUrl = URL.createObjectURL(file);
  $('#voice-preview').src = voiceUrl;
  $('#voice-preview').hidden = false;
  $('#voice-file-name').textContent = `${file.name} · AI voice ready`;
  $('#record-label').textContent = 'Replace with my voice';
  $('#record-time').textContent = 'VoiceStudio audio';
  showToast('AI voice imported. It will be included in your video.');
  event.target.value = '';
});

$('#copy-narration').addEventListener('click', async () => {
  const text = $('#narration').value.trim();
  if (!text) return showToast('Write your voiceover script first.');
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    $('#narration').focus();
    $('#narration').select();
    document.execCommand('copy');
  }
  showToast('Script copied. Paste it into VoiceStudio Speak.');
});

$('#export-button').addEventListener('click', exportPackage);

function currentScene() { return state.scenes[state.current]; }

function setColor(color) {
  state.color = color;
  $('#ink').value = color;
  const names = { '#24242b': 'Ink', '#ee5f55': 'Coral', '#5587ea': 'Blue', '#8058d6': 'Purple', '#398f69': 'Green' };
  $('#color-name').textContent = names[color.toLowerCase()] || 'Custom';
  document.querySelectorAll('.swatch').forEach((button) => button.classList.toggle('active', button.dataset.color.toLowerCase() === color.toLowerCase()));
  drawFrame(0, 0);
  saveProject();
}

function renderSceneList() {
  const list = $('#scene-list');
  list.replaceChildren();
  state.scenes.forEach((scene, index) => {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = `scene-tile${index === state.current ? ' active' : ''}`;
    tile.setAttribute('aria-label', `Edit scene ${index + 1}${scene.caption ? `: ${scene.caption}` : ''}`);
    tile.innerHTML = `<span class="scene-number">${String(index + 1).padStart(2, '0')}</span><span class="scene-mini" aria-hidden="true">${scene.action === 'think' ? '☁' : scene.action === 'sit' ? '⌂' : scene.action === 'jump' ? '↟' : scene.action === 'dance' ? '♫' : '〰'}</span><span class="scene-caption-mini"></span>`;
    tile.querySelector('.scene-caption-mini').textContent = scene.caption || scene.backdrop;
    tile.addEventListener('click', () => {
      state.current = index;
      renderSceneList();
      loadScene(index);
      saveProject();
    });
    list.append(tile);
  });
}

function loadScene(index) {
  state.current = index;
  const scene = currentScene();
  $('#scene-caption').value = scene.caption;
  $('#backdrop').value = scene.backdrop;
  $('#action').value = scene.action;
  $('#preview-label').textContent = `SCENE ${index + 1} PREVIEW`;
  $('#stage-start').hidden = true;
  updateStageCaption();
  drawFrame(0, 0);
}

function updateStageCaption(sceneIndex = state.current) {
  const text = state.scenes[sceneIndex]?.caption || '';
  const overlay = $('#stage-caption');
  overlay.textContent = text;
  overlay.hidden = !text;
}

function animatePreview() {
  const elapsed = (performance.now() - previewStarted) / 1000;
  const videoLength = Math.max(state.scenes.length * 4, $('#voice-preview').duration || 0);
  if (elapsed >= videoLength) {
    previewFrame = 0;
    $('#play-button').innerHTML = '<span>▶</span> Preview video';
    $('#voice-preview').pause();
    $('#voice-preview').currentTime = 0;
    drawFrame(0, 0);
    return;
  }
  const sceneIndex = Math.min(state.scenes.length - 1, Math.floor(elapsed / 4));
  const localTime = elapsed % 4;
  drawFrame(sceneIndex, localTime);
  $('#preview-label').textContent = `SCENE ${sceneIndex + 1} PREVIEW`;
  $('#preview-time').textContent = formatTime(elapsed);
  updateStageCaption(sceneIndex);
  previewFrame = requestAnimationFrame(animatePreview);
}

function drawFrame(sceneIndex, localTime) {
  const width = canvas.width;
  const height = canvas.height;
  const scale = Math.min(width / 360, height / 640);
  const offsetX = (width - 360 * scale) / 2;
  const offsetY = (height - 640 * scale) / 2;
  ctx.clearRect(0, 0, width, height);
  if (state.ratio === 'landscape') {
    const sceneType = state.scenes[sceneIndex]?.backdrop;
    ctx.fillStyle = sceneType === 'city' ? '#171b31' : sceneType === 'space' ? '#171931' : sceneType === 'room' ? '#d9bea0' : sceneType === 'plain' ? '#e9e2cf' : '#b9d5b5';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);
  drawBackdrop(state.scenes[sceneIndex]?.backdrop || 'park');
  drawStickman(state.scenes[sceneIndex]?.action || 'wave', localTime, state.color);
  ctx.restore();
  drawCanvasCaption(state.scenes[sceneIndex]?.caption || '', width, height);
}

function drawBackdrop(type) {
  const c = ctx;
  const sky = c.createLinearGradient(0, 0, 0, 640);
  if (type === 'city') { sky.addColorStop(0, '#10182e'); sky.addColorStop(1, '#55577d'); }
  else if (type === 'space') { sky.addColorStop(0, '#121631'); sky.addColorStop(1, '#403b6e'); }
  else if (type === 'room') { sky.addColorStop(0, '#efd8bd'); sky.addColorStop(1, '#d6ba9b'); }
  else if (type === 'plain') { sky.addColorStop(0, '#f5f1e4'); sky.addColorStop(1, '#e9e2cf'); }
  else { sky.addColorStop(0, '#bce6ed'); sky.addColorStop(1, '#e8efcf'); }
  c.fillStyle = sky; c.fillRect(0, 0, 360, 640);
  if (type === 'park') {
    c.fillStyle = '#fff1ae'; c.beginPath(); c.arc(288, 92, 32, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#a8c68a'; c.beginPath(); c.ellipse(74, 429, 152, 87, 0, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(302, 425, 167, 82, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#d9c9a0'; c.beginPath(); c.moveTo(132, 640); c.lineTo(164, 422); c.lineTo(198, 422); c.lineTo(233, 640); c.fill();
    c.fillStyle = '#728f5f'; c.fillRect(0, 497, 360, 143); drawTree(43, 431, 1);
    c.fillStyle = '#e6d8a8'; for (const [x, y] of [[91,518],[282,557],[68,590]]) { c.beginPath(); c.arc(x,y,3,0,Math.PI*2); c.fill(); }
  } else if (type === 'city') {
    c.fillStyle = '#282b45'; c.fillRect(0, 433, 360, 207);
    for (let i = 0; i < 6; i++) { const x = i * 67 - 8; const h = 126 + (i * 37 % 113); c.fillStyle = i % 2 ? '#333650' : '#272b46'; c.fillRect(x, 433 - h, 57, h); c.fillStyle = '#ffc879'; for (let yy = 453 - h; yy < 420; yy += 23) for (let xx = x + 10; xx < x + 50; xx += 18) if ((xx + yy + i) % 3) c.fillRect(xx, yy, 7, 10); }
    c.fillStyle = '#262638'; c.fillRect(0, 433, 360, 207); c.fillStyle = '#565365'; c.fillRect(0, 513, 360, 127); c.fillStyle = '#efe1af'; c.fillRect(0, 517, 360, 2);
  } else if (type === 'room') {
    c.fillStyle = '#b89070'; c.fillRect(0, 456, 360, 184); c.fillStyle = '#f7e4c6'; c.fillRect(34, 78, 113, 122); c.strokeStyle = '#9d785c'; c.lineWidth = 6; c.strokeRect(34, 78, 113, 122); c.beginPath(); c.moveTo(90,80); c.lineTo(90,198); c.moveTo(36,138); c.lineTo(145,138); c.stroke();
    c.fillStyle = '#695468'; c.fillRect(227, 343, 106, 113); c.fillStyle = '#514456'; c.fillRect(217, 333, 125, 16); c.fillStyle = '#946d55'; c.fillRect(212, 456, 138, 13); c.fillStyle = '#9b715b'; c.fillRect(52, 395, 75, 61); c.fillStyle = '#704f48'; c.fillRect(44, 385, 91, 14);
  } else if (type === 'space') {
    c.fillStyle = '#ffcf87'; c.beginPath(); c.arc(278, 154, 54, 0, Math.PI*2); c.fill(); c.fillStyle = '#e99181'; c.beginPath(); c.arc(259, 143, 54, 0, Math.PI*2); c.fill();
    for (let i=0;i<42;i++){const x=(i*83+17)%360,y=(i*137+29)%410;c.fillStyle=i%4?'#e7e2ff':'#ffe8a5';c.globalAlpha=.45+(i%5)*.1;c.beginPath();c.arc(x,y,i%5===0?2:1,0,Math.PI*2);c.fill()} c.globalAlpha=1;
    c.fillStyle='#39365c';c.beginPath();c.ellipse(171,603,214,75,0,Math.PI,Math.PI*2);c.fill();c.fillStyle='#5c5681';c.beginPath();c.ellipse(277,615,150,42,0,Math.PI,Math.PI*2);c.fill();
  } else {
    c.fillStyle = '#d7cfb9'; c.fillRect(0, 520, 360, 120); c.strokeStyle = '#e0d9c8'; c.lineWidth = 1; for(let y=26;y<640;y+=28){c.beginPath();c.moveTo(0,y);c.lineTo(360,y);c.stroke()}
  }
}

function drawTree(x, y, size) {
  ctx.save(); ctx.translate(x, y); ctx.scale(size, size); ctx.fillStyle='#735b45';ctx.fillRect(-7,-104,14,105);ctx.fillStyle='#52815d';for(const [a,b,r] of [[0,-128,34],[-20,-101,24],[20,-97,26]]){ctx.beginPath();ctx.arc(a,b,r,0,Math.PI*2);ctx.fill()}ctx.restore();
}

function drawStickman(action, time, color) {
  const c = ctx; const phase = time * Math.PI * 2 * .8; let x = 180; let ground = 480; let bob = Math.sin(phase) * 3;
  if (action === 'jump') { ground -= Math.abs(Math.sin(phase * .65)) * 70; bob = 0; }
  if (action === 'walk') x += Math.sin(phase * .5) * 35;
  if (action === 'dance') { x += Math.sin(phase) * 13; bob = Math.abs(Math.sin(phase)) * -9; }
  c.save(); c.translate(x, ground + bob); c.strokeStyle=color; c.fillStyle=color; c.lineWidth=8; c.lineCap='round'; c.lineJoin='round';
  // soft floor shadow
  c.globalAlpha=.15;c.beginPath();c.ellipse(0,5,33,7,0,0,Math.PI*2);c.fill();c.globalAlpha=1;
  const headY=-143, shoulderY=-98, hipY=-24;
  c.beginPath();c.arc(0,headY,27,0,Math.PI*2);c.fill();
  c.fillStyle='#fff';c.beginPath();c.arc(-9,headY-1,3,0,Math.PI*2);c.arc(9,headY-1,3,0,Math.PI*2);c.fill();
  c.strokeStyle='#fff';c.lineWidth=2.3;c.beginPath();c.arc(0,headY+3,8,.25,Math.PI-.25);c.stroke();
  c.strokeStyle=color;c.lineWidth=9;c.beginPath();c.moveTo(0,-115);c.lineTo(0,hipY);c.stroke();
  let leftArm=[-35,-63],rightArm=[35,-63],leftLeg=[-26,0],rightLeg=[26,0];
  if(action==='wave'){leftArm=[-38,-52];rightArm=[40,-139+Math.sin(phase)*6];rightLeg=[22,0]}
  if(action==='walk'){leftArm=[-36,-70+Math.sin(phase)*16];rightArm=[36,-70-Math.sin(phase)*16];leftLeg=[-33+Math.sin(phase)*25,Math.cos(phase)*13];rightLeg=[33-Math.sin(phase)*25,-Math.cos(phase)*13]}
  if(action==='jump'){leftArm=[-47,-130];rightArm=[47,-130];leftLeg=[-40,Math.sin(phase)*12];rightLeg=[40,-Math.sin(phase)*12]}
  if(action==='think'){leftArm=[-38,-61];rightArm=[27,-127];leftLeg=[-28,0];rightLeg=[28,0]}
  if(action==='sit'){c.beginPath();c.moveTo(0,hipY);c.lineTo(34,-17);c.lineTo(34,0);c.moveTo(34,-17);c.lineTo(69,-17);c.stroke();leftLeg=[-27,0];rightLeg=[0,0];leftArm=[-39,-61];rightArm=[36,-66]}
  if(action==='dance'){leftArm=[-54,-118];rightArm=[53,-119];leftLeg=[-42,0];rightLeg=[38,0]}
  c.beginPath();c.moveTo(-2,-97);c.lineTo(leftArm[0],leftArm[1]);c.moveTo(2,-97);c.lineTo(rightArm[0],rightArm[1]);c.moveTo(0,hipY);c.lineTo(leftLeg[0],leftLeg[1]);c.moveTo(0,hipY);c.lineTo(rightLeg[0],rightLeg[1]);c.stroke();
  if(action==='think'){c.fillStyle='#ffcf87';c.beginPath();c.arc(39,-177,6,0,Math.PI*2);c.arc(55,-194,9,0,Math.PI*2);c.fill()}
  c.restore();
}

function drawCanvasCaption(text, width, height) {
  if (!text.trim()) return;
  const scale = Math.min(width / 360, height / 640);
  const xOffset = (width - 360 * scale) / 2;
  const yOffset = (height - 640 * scale) / 2;
  ctx.save(); ctx.translate(xOffset,yOffset); ctx.scale(scale,scale);
  const words=text.trim().split(/\s+/); const lines=[]; let line=''; ctx.font='bold 15px Arial,sans-serif';
  for(const word of words){const next=line?`${line} ${word}`:word;if(ctx.measureText(next).width>294&&line){lines.push(line);line=word}else line=next} if(line)lines.push(line);
  const shown=lines.slice(0,3); const lineHeight=19;const boxHeight=shown.length*lineHeight+20;const boxY=577-boxHeight;
  ctx.fillStyle='rgba(16,16,21,.88)';roundedRect(ctx,17,boxY,326,boxHeight,8);ctx.fill();ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';shown.forEach((part,i)=>ctx.fillText(part,180,boxY+10+lineHeight*i+lineHeight/2,300));ctx.restore();
}

function roundedRect(context,x,y,w,h,r){context.beginPath();context.moveTo(x+r,y);context.arcTo(x+w,y,x+w,y+h,r);context.arcTo(x+w,y+h,x,y+h,r);context.arcTo(x,y+h,x,y,r);context.arcTo(x,y,x+w,y,r);context.closePath()}

async function startVoiceRecording() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return showToast('Voice recording needs Chrome and microphone permission.');
  try {
    microphone = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    voiceChunks = [];
    const type = ['audio/webm;codecs=opus','audio/webm','audio/mp4'].find((candidate) => MediaRecorder.isTypeSupported(candidate));
    voiceRecorder = new MediaRecorder(microphone, type ? { mimeType: type } : undefined);
    voiceRecorder.ondataavailable = (event) => { if (event.data.size) voiceChunks.push(event.data); };
    voiceRecorder.onstop = () => {
      voiceBlob = new Blob(voiceChunks, { type: voiceRecorder.mimeType || 'audio/webm' });
      voiceArchiveName = 'voiceover.webm';
      if (voiceUrl) URL.revokeObjectURL(voiceUrl);
      voiceUrl = URL.createObjectURL(voiceBlob);
      $('#voice-preview').src = voiceUrl;
      $('#voice-preview').hidden = false;
      $('#record-label').textContent = 'Record again';
      $('#voice-file-name').textContent = 'Your recording is ready';
      $('#record-button').classList.remove('recording');
      $('#record-time').textContent = `Recorded · ${formatTime((Date.now()-recordStarted)/1000)}`;
      microphone?.getTracks().forEach((track) => track.stop());
      microphone = null;
      clearInterval(recordTimer);
      showToast('Voiceover saved. Preview it or export your video.');
    };
    recordStarted = Date.now();
    voiceRecorder.start(250);
    $('#record-label').textContent = 'Stop recording';
    $('#record-button').classList.add('recording');
    $('#record-time').textContent = '00:00';
    recordTimer = setInterval(() => { $('#record-time').textContent = formatTime((Date.now()-recordStarted)/1000); }, 300);
  } catch (error) {
    showToast(error.name === 'NotAllowedError' ? 'Allow microphone access in Chrome site settings, then try again.' : 'Could not start the microphone. Try again in Chrome.');
  }
}

async function exportPackage() {
  if (!window.MediaRecorder || !canvas.captureStream) return showToast('Video export needs a browser with MediaRecorder support. Try Chrome on Android.');
  if (!state.scenes.some((scene) => scene.caption.trim())) return showToast('Add scene text so your video has captions.');
  if (!voiceBlob) return showToast('Record a voiceover first so it can be included in the video.');
  if (voiceRecorder?.state === 'recording') return showToast('Stop the voice recording before exporting.');
  const button = $('#export-button');
  const progress = $('#export-progress');
  button.disabled = true;
  $('#export-label').textContent = 'Exporting…';
  progress.hidden = false;
  $('#progress-bar').style.width = '3%';
  $('#progress-label').textContent = 'Preparing animation and voice…';
  let audioUrl = '';
  let videoStream;
  try {
    const videoLength = Math.max(state.scenes.length * 4, ($('#voice-preview').duration || 0) + .4);
    const audio = new Audio(voiceUrl);
    audioUrl = voiceUrl;
    audio.preload = 'auto';
    await waitForAudio(audio);
    const audioStream = audio.captureStream?.() || audio.mozCaptureStream?.();
    if (!audioStream?.getAudioTracks().length) throw new Error('This browser cannot include the recorded voice in the export. Please use Chrome on Android.');
    videoStream = canvas.captureStream(30);
    audioStream.getAudioTracks().forEach((track) => videoStream.addTrack(track));
    const mime = ['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find((candidate) => MediaRecorder.isTypeSupported(candidate));
    if (!mime) throw new Error('This browser cannot make a WebM video. Try Chrome on Android.');
    const recorder = new MediaRecorder(videoStream, { mimeType: mime, videoBitsPerSecond: 3500000 });
    const chunks = [];
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    const stopped = new Promise((resolve, reject) => { recorder.onstop = resolve; recorder.onerror = () => reject(new Error('Video recording stopped unexpectedly.')); });
    const started = performance.now();
    recorder.start(500);
    await audio.play();
    $('#progress-label').textContent = 'Drawing scenes and captions…';
    await new Promise((resolve) => {
      const step = (now) => {
        const elapsed = (now - started) / 1000;
        const progressPct = Math.min(96, 8 + (elapsed / videoLength) * 88);
        $('#progress-bar').style.width = `${progressPct}%`;
        const sceneIndex = Math.min(state.scenes.length - 1, Math.floor(elapsed / 4));
        drawFrame(sceneIndex, elapsed % 4);
        if (elapsed >= videoLength) { recorder.stop(); resolve(); }
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    await stopped;
    audio.pause();
    const videoBlob = new Blob(chunks, { type: mime });
    const project = { app: 'Stickman Studio', version: 1, format: state.ratio, stickmanColor: state.color, narrationScript: state.narration, scenes: state.scenes, exportedAt: new Date().toISOString() };
    const files = [
      { name: 'stickman-video.webm', data: new Uint8Array(await videoBlob.arrayBuffer()) },
      { name: voiceArchiveName, data: new Uint8Array(await voiceBlob.arrayBuffer()) },
      { name: 'captions.srt', data: new TextEncoder().encode(makeSrt(videoLength)) },
      { name: 'stickman-project.json', data: new TextEncoder().encode(JSON.stringify(project, null, 2)) },
    ];
    $('#progress-label').textContent = 'Packing your files…';
    $('#progress-bar').style.width = '98%';
    const zip = makeZip(files);
    downloadBlob(zip, 'stickman-video-package.zip');
    $('#progress-bar').style.width = '100%';
    $('#progress-label').textContent = 'Package downloaded';
    showToast('Your video, captions, and editable project are packed together.');
  } catch (error) {
    showToast(error.message || 'Export failed. Try again in Chrome on Android.');
    $('#progress-label').textContent = 'Export failed';
  } finally {
    videoStream?.getTracks().forEach((track) => track.stop());
    button.disabled = false;
    $('#export-label').textContent = 'Export video package';
    setTimeout(() => { progress.hidden = true; }, 2800);
    drawFrame(state.current, 0);
  }
}

function waitForAudio(audio) {
  if (Number.isFinite(audio.duration) && audio.duration > 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Voice recording could not be loaded. Try recording again.')), 8000);
    audio.addEventListener('loadedmetadata', () => { clearTimeout(timer); resolve(); }, { once: true });
    audio.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Voice recording could not be read by this browser.')); }, { once: true });
    audio.load();
  });
}

function makeSrt(videoLength) {
  return state.scenes.map((scene, index) => {
    const start = index * 4;
    const end = index === state.scenes.length - 1 ? videoLength : Math.min(videoLength, (index + 1) * 4);
    return `${index + 1}\n${srtTime(start)} --> ${srtTime(end)}\n${scene.caption.trim() || ' '}\n`;
  }).join('\n');
}
function srtTime(seconds) { const millis = Math.floor((seconds % 1) * 1000); const whole = Math.floor(seconds); return `${String(Math.floor(whole/3600)).padStart(2,'0')}:${String(Math.floor(whole/60)%60).padStart(2,'0')}:${String(whole%60).padStart(2,'0')},${String(millis).padStart(3,'0')}`; }
function formatTime(seconds) { if (!Number.isFinite(seconds)) return '0:00'; return `${Math.floor(seconds/60)}:${String(Math.floor(seconds%60)).padStart(2,'0')}`; }
function safeAudioExtension(name, mime) {
  const match = name.toLowerCase().match(/\.(wav|mp3|m4a|aac|ogg|webm)$/);
  if (match) return `.${match[1]}`;
  if (mime.includes('wav')) return '.wav';
  if (mime.includes('mpeg')) return '.mp3';
  if (mime.includes('mp4')) return '.m4a';
  if (mime.includes('ogg')) return '.ogg';
  return '.webm';
}

function makeZip(files) {
  const encoder = new TextEncoder(); const localParts=[]; const centralParts=[]; let offset=0;
  for(const file of files){
    const name=encoder.encode(file.name); const data=file.data; const crc=crc32(data); const local=new Uint8Array(30+name.length); const lv=new DataView(local.buffer);
    lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x0800,true);lv.setUint16(8,0,true);lv.setUint16(10,0,true);lv.setUint16(12,0,true);lv.setUint32(14,crc,true);lv.setUint32(18,data.length,true);lv.setUint32(22,data.length,true);lv.setUint16(26,name.length,true);lv.setUint16(28,0,true);local.set(name,30);
    const central=new Uint8Array(46+name.length);const cv=new DataView(central.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x0800,true);cv.setUint16(10,0,true);cv.setUint16(12,0,true);cv.setUint16(14,0,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,name.length,true);cv.setUint16(30,0,true);cv.setUint16(32,0,true);cv.setUint16(34,0,true);cv.setUint16(36,0,true);cv.setUint32(38,0,true);cv.setUint32(42,offset,true);central.set(name,46);
    localParts.push(local,data);centralParts.push(central);offset+=local.length+data.length;
  }
  const centralSize=centralParts.reduce((sum,part)=>sum+part.length,0);const end=new Uint8Array(22);const ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(4,0,true);ev.setUint16(6,0,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);ev.setUint16(20,0,true);
  return new Blob([...localParts,...centralParts,end],{type:'application/zip'});
}
function crc32(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}return(crc^0xffffffff)>>>0}
function downloadBlob(blob,name){const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}

function saveProject() {
  try { localStorage.setItem('stickman-studio-project', JSON.stringify(state)); $('#save-state').textContent = 'Saved on this device'; }
  catch { $('#save-state').textContent = 'Project is open'; }
}
function restoreProject() {
  try {
    const saved=JSON.parse(localStorage.getItem('stickman-studio-project')||'null');
    if(saved?.scenes?.length){state.ratio=saved.ratio==='landscape'?'landscape':'portrait';state.color=saved.color||'#24242b';state.scenes=saved.scenes.slice(0,12);state.current=Math.min(saved.current||0,state.scenes.length-1);state.narration=saved.narration||'';}
  } catch { localStorage.removeItem('stickman-studio-project'); }
  $('#ratio').value=state.ratio;stageWrap.classList.toggle('landscape',state.ratio==='landscape');canvas.width=state.ratio==='portrait'?720:1280;canvas.height=state.ratio==='portrait'?1280:720;
  $('#narration').value=state.narration;$('#ink').value=state.color;setColor(state.color);
}
function showToast(message){const toast=$('#toast');toast.textContent=message;toast.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),3300)}

window.addEventListener('beforeunload', () => { if (voiceUrl) URL.revokeObjectURL(voiceUrl); microphone?.getTracks().forEach((track)=>track.stop()); });
