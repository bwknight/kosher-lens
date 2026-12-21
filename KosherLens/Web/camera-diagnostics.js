// One isolated, opt-in camera session. All measurements are local and ephemeral.
let diagnosticsCancel = null;
function stopDiagnostics() {
  diagnosticsCancel?.();
  diagnosticsCancel = null;
}

function cameraMedian(values) {
  if (!values.length) return 'Unavailable';
  const a = values.slice().sort((x,y)=>x-y), i = Math.floor(a.length/2);
  return Math.round(a.length%2 ? a[i] : (a[i-1]+a[i])/2)+' ms';
}

async function cameraDiagnostics() {
  endShelf();
  show('Camera speed test',
    '<p>Hold a package in the center for 12 seconds. Photos stay on this device and are discarded after processing.</p>'+
    '<video id="diagnosticVideo" playsinline muted></video>'+
    '<p id="diagnosticStatus" role="status">Waiting for camera access…</p>'+
    button('Cancel test','startShelf()'));
  const video = $('#diagnosticVideo'), status = $('#diagnosticStatus');
  const session = run, duration = 12000;
  let camera, engine, frameCallback, deadline, tick, next, readyAt, starting = true;
  const current = () => session === run && diagnosticsCancel === release;
  function release() {
    clearTimeout(deadline);
    clearTimeout(next);
    clearInterval(tick);
    if (frameCallback != null) video.cancelVideoFrameCallback?.(frameCallback);
    document.removeEventListener('visibilitychange', onHidden);
    engine?.terminate();
    camera?.getTracks().forEach(track=>track.stop());
    video.srcObject = null;
  }
  diagnosticsCancel = release;
  const back = button('Run again','cameraDiagnostics()','primary')+button('Back to shelf scanner','startShelf()');
  function fail(message) {
    if (current()) show('Camera test stopped','<p>'+esc(message)+'</p>'+back);
  }
  function onHidden() {
    if (document.hidden && !starting) fail('Keep this page in view during the test.');
  }
  document.addEventListener('visibilitychange', onHidden);
  try {
    camera = await navigator.mediaDevices.getUserMedia({
      video:{facingMode:{ideal:'environment'},width:{ideal:1920}}, audio:false
    });
    if (!current()) {
      camera.getTracks().forEach(track=>track.stop());
      return;
    }
    starting = false;
    if (document.hidden) return onHidden();
    camera.getVideoTracks()[0]?.addEventListener('ended',()=>fail('Camera disconnected.'),{once:true});
    deadline = setTimeout(()=>fail('Camera took too long to start. Close other camera apps and try again.'),10000);
    video.srcObject = camera;
    await video.play();
    if (!current()) return;
    clearTimeout(deadline);
  } catch (e) {
    fail(e.name === 'NotAllowedError' ? 'Allow camera access in your browser to run the test.' :
      'Camera unavailable. Open this site in your phone browser and try again.');
    return;
  }

  const started = performance.now(), timings = [], layouts = [];
  let frames = null, base, error = '', lastTime = -1;
  // Count frames actually presented, independent of analysis cadence.
  const usesCallbacks = typeof video.requestVideoFrameCallback === 'function';
  function sampleCount(value) {
    if (!Number.isFinite(value)) return;
    if (base === undefined) base = value;
    frames = Math.max(0, value-base);
  }
  function presented(now, metadata) {
    if (!current()) return;
    sampleCount(metadata.presentedFrames);
    frameCallback = video.requestVideoFrameCallback(presented);
  }
  function readFrames() {
    if (usesCallbacks) return;
    const stats = video.getVideoPlaybackQuality?.();
    if (stats) sampleCount(stats.totalVideoFrames - stats.droppedVideoFrames);
  }
  if (usesCallbacks) frameCallback = video.requestVideoFrameCallback(presented);
  else readFrames();
  function update() {
    if (!current()) return;
    readFrames();
    const remaining = Math.max(0,Math.ceil((duration-performance.now()+started)/1000));
    status.textContent = remaining+' s left · '+(frames === null ? 'Frame count unavailable' : frames+' frames')+
      ' · '+timings.length+' completed comparisons';
  }
  function finish() {
    if (!current()) return;
    readFrames();
    const seconds = (performance.now() - started)/1000;
    const count = frames === null ? 'Frame count unavailable in this browser' :
      frames+' frames · '+(frames/seconds).toFixed(1)+' fps';
    const latency = timings.slice(1);
    show('Camera test results',
      '<strong>'+video.videoWidth+' × '+video.videoHeight+' · '+seconds.toFixed(1)+' s</strong>'+
      '<p>'+count+'</p>'+
      '<small>Median shelf layout time</small><strong>'+cameraMedian(layouts)+'</strong>'+
      '<small>First comparison including model startup</small><strong>'+cameraMedian(timings.slice(0,1))+'</strong>'+
      '<small>Median repeat comparison ('+latency.length+' samples)</small><strong>'+cameraMedian(latency)+'</strong>'+
      '<p class="note">'+esc(error || (frames===0 ? 'No advancing frames measured. Check the camera and try again.' :
        !timings.length ? 'No comparison finished in time. Check the connection for model loading and try again.' :
        !latency.length ? 'Only one comparison finished. Run again to measure repeat speed.' :
        'This measures one package at a time. A full shelf needs more work.'))+'</p>'+
      '<small>Comparisons include crop, preprocessing and model response. Camera speed does not measure recognition accuracy.</small>'+back);
  }
  deadline = setTimeout(finish,duration);
  tick = setInterval(update,1000);
  update();
  function unavailable() {
    if (!current()) return;
    error = 'Visual comparisons unavailable. Check the connection for model loading and try again.';
    status.textContent = 'Measuring camera speed only…';
    engine?.terminate();
    engine = null;
  }
  // Issue one request at a time, using a fresh camera frame for each comparison.
  function compare() {
    if (!current() || !engine || performance.now()-started >= duration) return;
    if (!video.videoWidth || !video.videoHeight || video.currentTime === lastTime) {
      next = setTimeout(compare,100);
      return;
    }
    lastTime = video.currentTime;
    try {
      const begin = performance.now(), src = shelfCanvas(video,1440);
      const boxes = shelfLayout(src);
      readyAt = performance.now();
      layouts.push(readyAt-begin);
      const distance = b => Math.hypot(b.x+b.w/2-.5,b.y+b.h/2-.5);
      const center = boxes.sort((a,b)=>distance(a)-distance(b))[0];
      const pixels = visualInputs(center ? shelfCrop(src,center,740) : src)[0];
      engine.postMessage([pixels],[pixels.buffer]);
    } catch { unavailable(); }
  }
  try {
    engine = new Worker('vision/worker.js?v=14');
    engine.onerror = unavailable;
    engine.onmessage = ({data})=>{
      if (!current() || !engine) return;
      if (!Array.isArray(data?.hits)) return unavailable();
      timings.push(performance.now()-readyAt);
      next = setTimeout(compare,420);
    };
    compare();
  } catch { unavailable(); }
}
