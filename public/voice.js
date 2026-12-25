/* The Hunt - voice chat over WebRTC, signalled through the game socket.
 * If the mic is refused or missing, everything here fails quietly and the
 * game carries on without it. */

(function () {
  'use strict';

  var state = 'off'; // off | connecting | on | denied
  var pc = null;
  var localStream = null;
  var send = function () {};
  var onState = function () {};
  var audioEl = null;
  var muted = false;
  var started = false;
  var makingOffer = false;
  var remoteSet = false;

  var ICE = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  };

  function setState(next, detail) {
    state = next;
    onState(next, detail || null);
  }

  function supported() {
    return Boolean(
      window.RTCPeerConnection &&
        navigator.mediaDevices &&
        navigator.mediaDevices.getUserMedia
    );
  }

  function ensurePeer() {
    if (pc) return pc;
    pc = new RTCPeerConnection(ICE);

    if (localStream) {
      localStream.getTracks().forEach(function (track) {
        pc.addTrack(track, localStream);
      });
    }

    pc.onicecandidate = function (event) {
      if (event.candidate) send('rtc-ice', { candidate: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate });
    };

    pc.ontrack = function (event) {
      if (audioEl) {
        audioEl.srcObject = event.streams[0];
        audioEl.play().catch(function () {});
      }
    };

    pc.onconnectionstatechange = function () {
      if (!pc) return;
      if (pc.connectionState === 'connected') setState('on');
      if (pc.connectionState === 'failed') setState('denied', 'connection failed');
    };

    return pc;
  }

  function start() {
    if (!supported()) {
      setState('denied', 'no microphone on this device');
      return Promise.resolve(false);
    }
    if (state === 'on') return Promise.resolve(true);
    setState('connecting');

    return navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })
      .then(function (stream) {
        localStream = stream;
        started = true;
        ensurePeer();
        setState('on');
        return true;
      })
      .catch(function (err) {
        started = false;
        setState('denied', (err && err.name) || 'blocked');
        return false;
      });
  }

  function offer() {
    if (!pc || makingOffer) return Promise.resolve(false);
    makingOffer = true;
    return pc
      .createOffer()
      .then(function (desc) {
        return pc.setLocalDescription(desc);
      })
      .then(function () {
        send('rtc-offer', { sdp: pc.localDescription.sdp, type: pc.localDescription.type });
        makingOffer = false;
        return true;
      })
      .catch(function () {
        makingOffer = false;
        return false;
      });
  }

  function handleOffer(payload) {
    if (!payload || !payload.sdp) return Promise.resolve(false);
    var chain = state === 'on' ? Promise.resolve(true) : start();
    return chain.then(function () {
      var peer = ensurePeer();
      return peer
        .setRemoteDescription({ type: 'offer', sdp: payload.sdp })
        .then(function () {
          remoteSet = true;
          return peer.createAnswer();
        })
        .then(function (desc) {
          return peer.setLocalDescription(desc);
        })
        .then(function () {
          send('rtc-answer', { sdp: peer.localDescription.sdp, type: peer.localDescription.type });
          return true;
        });
    }).catch(function () {
      return false;
    });
  }

  function handleAnswer(payload) {
    if (!pc || !payload || !payload.sdp) return Promise.resolve(false);
    if (pc.signalingState === 'stable') return Promise.resolve(false);
    return pc
      .setRemoteDescription({ type: 'answer', sdp: payload.sdp })
      .then(function () {
        remoteSet = true;
        return true;
      })
      .catch(function () {
        return false;
      });
  }

  function handleIce(payload) {
    if (!pc || !payload || !payload.candidate) return;
    pc.addIceCandidate(payload.candidate).catch(function () {});
  }

  function setMuted(next) {
    muted = Boolean(next);
    if (localStream) {
      localStream.getAudioTracks().forEach(function (track) {
        track.enabled = !muted;
      });
    }
    return muted;
  }

  function stop() {
    if (localStream) {
      localStream.getTracks().forEach(function (track) {
        track.stop();
      });
      localStream = null;
    }
    if (pc) {
      pc.close();
      pc = null;
    }
    remoteSet = false;
    makingOffer = false;
    setState('off');
  }

  function inboundBytes() {
    if (!pc) return Promise.resolve(0);
    return pc.getStats().then(function (report) {
      var total = 0;
      report.forEach(function (entry) {
        if (entry.type === 'inbound-rtp' && entry.kind === 'audio') total += entry.bytesReceived || 0;
      });
      return total;
    }).catch(function () {
      return 0;
    });
  }

  function connectionState() {
    if (!pc) return 'none';
    return pc.connectionState;
  }

  window.HuntVoice = {
    init: function (options) {
      send = options.send;
      onState = options.onState || function () {};
      audioEl = options.audio || null;
    },
    start: start,
    offer: offer,
    handleOffer: handleOffer,
    handleAnswer: handleAnswer,
    handleIce: handleIce,
    setMuted: setMuted,
    isMuted: function () {
      return muted;
    },
    stop: stop,
    state: function () {
      return state;
    },
    started: function () {
      return started;
    },
    connectionState: connectionState,
    inboundBytes: inboundBytes
  };
})();
