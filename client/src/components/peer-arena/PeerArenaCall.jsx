import { useCallback, useEffect, useRef, useState } from 'react'
import {
  FaBrain,
  FaMicrophone,
  FaMicrophoneSlash,
  FaPhoneSlash,
  FaVideo,
  FaVideoSlash,
} from 'react-icons/fa'

function PeerArenaCall({ socket, session, onLeave, onTranscriptionStatusChange }) {
  const [localStream, setLocalStream] = useState(null)
  const [remoteStream, setRemoteStream] = useState(null)
  const [callError, setCallError] = useState('')
  const [callStatus, setCallStatus] = useState('Camera and microphone are off.')
  const [isMicEnabled, setIsMicEnabled] = useState(true)
  const [isCameraEnabled, setIsCameraEnabled] = useState(true)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [transcriptionMessage, setTranscriptionMessage] = useState('')
  const [followUpPrompt, setFollowUpPrompt] = useState('')
  const [isRequestingPrompt, setIsRequestingPrompt] = useState(false)

  const localVideoRef = useRef(null)
  const remoteVideoRef = useRef(null)
  const localStreamRef = useRef(null)
  const peerConnectionRef = useRef(null)
  const peerMediaReadyRef = useRef(false)
  const offerStartedRef = useRef(false)
  const iceRestartInProgressRef = useRef(false)
  const iceRestartAttemptsRef = useRef(0)
  const iceRestartTimerRef = useRef(null)
  const restartIceRef = useRef(null)
  const pendingIceCandidatesRef = useRef([])
  const recognitionRef = useRef(null)
  const recognitionActiveRef = useRef(false)
  const recognitionRestartRef = useRef(null)
  const pendingSignalsRef = useRef([])
  const isMountedRef = useRef(true)

  const stopTranscription = useCallback((updateUi = true) => {
    recognitionActiveRef.current = false
    clearTimeout(recognitionRestartRef.current)
    if (recognitionRef.current) {
      recognitionRef.current.onend = null
      recognitionRef.current.onresult = null
      recognitionRef.current.onerror = null
      try {
        recognitionRef.current.stop()
      } catch (error) {
        if (updateUi) {
          setTranscriptionMessage(error.message || 'Speech recognition could not stop cleanly.')
        }
      }
      recognitionRef.current = null
    }
    if (updateUi) {
      setIsTranscribing(false)
      onTranscriptionStatusChange('stopped')
    }
  }, [onTranscriptionStatusChange])

  const sendSignal = useCallback((type, data) => new Promise(resolve => {
    if (!isMountedRef.current) {
      resolve(false)
      return
    }
    socket.timeout(10000).emit('arena:signal', { type, data }, (timeoutError, response) => {
      if (!isMountedRef.current) {
        resolve(false)
        return
      }
      if (timeoutError || !response?.ok) {
        setCallError(response?.message || 'Could not send call setup data.')
        resolve(false)
        return
      }
      resolve(true)
    })
  }), [socket])

  const restartIce = useCallback(async () => {
    const connection = peerConnectionRef.current
    if (
      !connection
      || String(session.offererUserId) !== String(session.yourUserId)
      || iceRestartInProgressRef.current
      || iceRestartAttemptsRef.current >= 3
      || connection.signalingState !== 'stable'
      || !['disconnected', 'failed'].includes(connection.iceConnectionState)
    ) return

    iceRestartInProgressRef.current = true
    iceRestartAttemptsRef.current += 1
    setCallStatus('Connection interrupted. Trying to restore the call...')

    try {
      const offer = await connection.createOffer({ iceRestart: true })
      if (!isMountedRef.current) return
      await connection.setLocalDescription(offer)
      if (!isMountedRef.current) return
      const sent = await sendSignal('offer', {
        type: connection.localDescription.type,
        sdp: connection.localDescription.sdp,
      })
      if (!sent) {
        await connection.setLocalDescription({ type: 'rollback' })
        iceRestartInProgressRef.current = false
        return
      }
      clearTimeout(iceRestartTimerRef.current)
      iceRestartTimerRef.current = setTimeout(async () => {
        if (['disconnected', 'failed'].includes(connection.iceConnectionState)) {
          if (connection.signalingState !== 'stable') {
            try {
              await connection.setLocalDescription({ type: 'rollback' })
            } catch (error) {
              setCallError(error.message || 'Could not retry the video connection.')
              return
            }
          }
          iceRestartInProgressRef.current = false
          if (iceRestartAttemptsRef.current < 3) {
            restartIceRef.current?.()
          } else {
            setCallStatus('Could not restore the call. This network may require a TURN server.')
          }
        } else {
          iceRestartInProgressRef.current = false
        }
      }, 10000)
    } catch (error) {
      if (connection.signalingState !== 'stable') {
        try {
          await connection.setLocalDescription({ type: 'rollback' })
        } catch {
          setCallError('Could not reset the video connection after a restart attempt.')
        }
      }
      iceRestartInProgressRef.current = false
      if (isMountedRef.current) {
        setCallError(error.message || 'Could not restart the video connection.')
      }
    }
  }, [sendSignal, session.offererUserId, session.yourUserId])

  restartIceRef.current = restartIce

  const createPeerConnection = useCallback((stream = localStreamRef.current) => {
    if (peerConnectionRef.current) return peerConnectionRef.current

    const connection = new RTCPeerConnection({
      iceServers: session.iceServers,
    })
    stream?.getTracks().forEach(track => connection.addTrack(track, stream))
    connection.onicecandidate = event => {
      if (event.candidate) {
        socket.emit('arena:signal', {
          type: 'ice',
          data: event.candidate.toJSON(),
        })
      }
    }
    connection.ontrack = event => {
      if (event.streams[0]) setRemoteStream(event.streams[0])
    }
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'connected') {
        setCallStatus('You are connected to your peer.')
      } else if (connection.connectionState === 'failed') {
        setCallStatus('Connection failed. Retrying; restrictive mobile networks may require a TURN server.')
      } else if (connection.connectionState === 'disconnected') {
        setCallStatus('Connection interrupted. Trying to reconnect...')
      }
    }
    connection.oniceconnectionstatechange = () => {
      if (connection.iceConnectionState === 'connected' || connection.iceConnectionState === 'completed') {
        clearTimeout(iceRestartTimerRef.current)
        iceRestartInProgressRef.current = false
        iceRestartAttemptsRef.current = 0
        setCallStatus('You are connected to your peer.')
      } else if (connection.iceConnectionState === 'failed') {
        clearTimeout(iceRestartTimerRef.current)
        restartIceRef.current?.()
      } else if (connection.iceConnectionState === 'disconnected') {
        clearTimeout(iceRestartTimerRef.current)
        iceRestartTimerRef.current = setTimeout(() => {
          if (connection.iceConnectionState === 'disconnected') {
            restartIceRef.current?.()
          }
        }, 5000)
      }
    }
    peerConnectionRef.current = connection
    return connection
  }, [session.iceServers, socket])

  const maybeCreateOffer = useCallback(async () => {
    if (
      !peerMediaReadyRef.current
      || !localStreamRef.current
      || String(session.offererUserId) !== String(session.yourUserId)
      || offerStartedRef.current
    ) return

    const connection = createPeerConnection()
    if (connection.signalingState !== 'stable') return

    offerStartedRef.current = true
    try {
      const offer = await connection.createOffer()
      if (!isMountedRef.current) return
      await connection.setLocalDescription(offer)
      if (!isMountedRef.current) return
      sendSignal('offer', {
        type: connection.localDescription.type,
        sdp: connection.localDescription.sdp,
      })
    } catch (error) {
      offerStartedRef.current = false
      if (isMountedRef.current) {
        setCallError(error.message || 'Could not start the video connection.')
      }
    }
  }, [createPeerConnection, sendSignal, session.offererUserId, session.yourUserId])

  const handleSignal = useCallback(async ({ type, data } = {}) => {
    const connection = peerConnectionRef.current
    if (!connection) {
      pendingSignalsRef.current.push({ type, data })
      return
    }

    try {
      if (type === 'offer') {
        await connection.setRemoteDescription(data)
        const pendingCandidates = pendingIceCandidatesRef.current
        pendingIceCandidatesRef.current = []
        await Promise.all(pendingCandidates.map(candidate => connection.addIceCandidate(candidate)))
        const answer = await connection.createAnswer()
        await connection.setLocalDescription(answer)
        sendSignal('answer', {
          type: connection.localDescription.type,
          sdp: connection.localDescription.sdp,
        })
      } else if (type === 'answer') {
        await connection.setRemoteDescription(data)
        clearTimeout(iceRestartTimerRef.current)
        iceRestartInProgressRef.current = false
        const pendingCandidates = pendingIceCandidatesRef.current
        pendingIceCandidatesRef.current = []
        await Promise.all(pendingCandidates.map(candidate => connection.addIceCandidate(candidate)))
      } else if (type === 'ice') {
        if (connection.remoteDescription) {
          await connection.addIceCandidate(data)
        } else {
          pendingIceCandidatesRef.current.push(data)
        }
      }
    } catch (error) {
      if (isMountedRef.current) {
        setCallError(error.message || 'Could not complete the video connection.')
      }
    }
  }, [sendSignal])

  useEffect(() => {
    if (localVideoRef.current) localVideoRef.current.srcObject = localStream
  }, [localStream])

  useEffect(() => {
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream
  }, [remoteStream])

  useEffect(() => {
    const handlePeerMediaReady = () => {
      peerMediaReadyRef.current = true
      maybeCreateOffer()
    }
    const handlePeerReconnected = () => restartIceRef.current?.()
    const handleSocketReconnect = () => restartIceRef.current?.()
    socket.on('arena:peer-media-ready', handlePeerMediaReady)
    socket.on('arena:signal', handleSignal)
    socket.on('arena:peer-reconnected', handlePeerReconnected)
    socket.on('connect', handleSocketReconnect)
    const handleFollowUpPrompt = ({ prompt } = {}) => {
      if (typeof prompt === 'string') setFollowUpPrompt(prompt)
    }
    socket.on('arena:follow-up-prompt', handleFollowUpPrompt)
    return () => {
      socket.off('arena:peer-media-ready', handlePeerMediaReady)
      socket.off('arena:signal', handleSignal)
      socket.off('arena:peer-reconnected', handlePeerReconnected)
      socket.off('connect', handleSocketReconnect)
      socket.off('arena:follow-up-prompt', handleFollowUpPrompt)
    }
  }, [handleSignal, maybeCreateOffer, socket])

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      stopTranscription(false)
      clearTimeout(iceRestartTimerRef.current)
      localStreamRef.current?.getTracks().forEach(track => track.stop())
      if (peerConnectionRef.current) {
        peerConnectionRef.current.onicecandidate = null
        peerConnectionRef.current.ontrack = null
        peerConnectionRef.current.onconnectionstatechange = null
        peerConnectionRef.current.oniceconnectionstatechange = null
        peerConnectionRef.current.close()
      }
    }
  }, [stopTranscription])

  const startTranscription = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setTranscriptionMessage('Speech recognition is not supported in this browser. The call can continue without AI transcript feedback.')
      onTranscriptionStatusChange('unsupported')
      return
    }

    const recognition = new SpeechRecognition()
    recognition.continuous = true
    recognition.interimResults = false
    recognition.lang = navigator.language || 'en-US'
    recognition.onresult = event => {
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const text = event.results[index][0]?.transcript?.trim()
        if (event.results[index].isFinal && text) {
          socket.emit('arena:transcript-segment', { text }, response => {
            if (!isMountedRef.current) return
            if (!response?.ok) {
              setTranscriptionMessage(response?.message || 'The transcript could not be shared with the AI referee.')
            }
          })
        }
      }
    }
    recognition.onerror = event => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        recognitionActiveRef.current = false
        setIsTranscribing(false)
        setTranscriptionMessage('Speech recognition permission was denied. The call can continue without transcript feedback.')
        onTranscriptionStatusChange('denied')
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setTranscriptionMessage('Speech recognition stopped. You can try starting it again.')
        onTranscriptionStatusChange('error')
      }
    }
    recognition.onend = () => {
      if (!recognitionActiveRef.current) return
      recognitionRestartRef.current = setTimeout(() => {
        if (!recognitionActiveRef.current) return
        try {
          recognition.start()
        } catch (error) {
          recognitionActiveRef.current = false
          setIsTranscribing(false)
          setTranscriptionMessage(error.message || 'Speech recognition could not restart.')
          onTranscriptionStatusChange('error')
        }
      }, 500)
    }

    try {
      recognition.start()
      recognitionRef.current = recognition
      recognitionActiveRef.current = true
      setIsTranscribing(true)
      setTranscriptionMessage('Speech transcription is on for this session.')
      onTranscriptionStatusChange('active')
    } catch (error) {
      setTranscriptionMessage(error.message || 'Speech recognition could not start.')
      onTranscriptionStatusChange('error')
    }
  }

  const enableMedia = async () => {
    setCallError('')
    if (!navigator.mediaDevices?.getUserMedia) {
      setCallError('Camera and microphone access requires a supported browser and a secure connection.')
      return
    }

    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: { width: { ideal: 640 }, height: { ideal: 480 } },
      })
      if (!isMountedRef.current) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      localStreamRef.current = stream
      setLocalStream(stream)
      const connection = createPeerConnection(stream)
      const pendingSignals = pendingSignalsRef.current
      pendingSignalsRef.current = []
      for (const signal of pendingSignals) {
        await handleSignal(signal)
      }
      if (!isMountedRef.current) return
      const response = await new Promise(resolve => {
        socket.timeout(10000).emit('arena:media-ready', (timeoutError, result) => {
          resolve(timeoutError
            ? { ok: false, message: 'The server did not confirm camera readiness.' }
            : result)
        })
      })
      if (!isMountedRef.current) return
      if (!response?.ok) {
        stream.getTracks().forEach(track => track.stop())
        localStreamRef.current = null
        setLocalStream(null)
        connection.close()
        peerConnectionRef.current = null
        setCallError(response?.message || 'Could not notify your peer that your camera is ready.')
        return
      }
      setCallStatus('Camera is ready. Waiting for your peer to enable their camera...')
      maybeCreateOffer()
      if (session.transcriptionEnabled) {
        setTranscriptionMessage('Both participants consented. Start transcription when you are ready.')
      }
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop())
      localStreamRef.current = null
      peerConnectionRef.current?.close()
      peerConnectionRef.current = null
      if (!isMountedRef.current) return
      setLocalStream(null)
      setCallError(error.message || 'Camera or microphone permission was denied.')
    }
  }

  const toggleMicrophone = () => {
    const enabled = !isMicEnabled
    localStreamRef.current?.getAudioTracks().forEach(track => {
      track.enabled = enabled
    })
    setIsMicEnabled(enabled)
  }

  const toggleCamera = () => {
    const enabled = !isCameraEnabled
    localStreamRef.current?.getVideoTracks().forEach(track => {
      track.enabled = enabled
    })
    setIsCameraEnabled(enabled)
  }

  const requestFollowUp = () => {
    setIsRequestingPrompt(true)
    setFollowUpPrompt('')
    socket.timeout(30000).emit('arena:follow-up', (timeoutError, response) => {
      if (!isMountedRef.current) return
      setIsRequestingPrompt(false)
      if (timeoutError || !response?.ok) {
        setCallError(response?.message || 'The AI referee could not create a follow-up prompt.')
      }
    })
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              You are the {session.yourRole}
            </p>
            <p className="text-xs text-slate-500">{callStatus}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!localStream ? (
              <button
                type="button"
                onClick={enableMedia}
                className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Enable camera and microphone
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={toggleMicrophone}
                  aria-label={isMicEnabled ? 'Mute microphone' : 'Unmute microphone'}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  {isMicEnabled ? <FaMicrophone /> : <FaMicrophoneSlash />}
                </button>
                <button
                  type="button"
                  onClick={toggleCamera}
                  aria-label={isCameraEnabled ? 'Turn camera off' : 'Turn camera on'}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  {isCameraEnabled ? <FaVideo /> : <FaVideoSlash />}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onLeave}
              className="flex items-center gap-2 rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
            >
              <FaPhoneSlash />
              Leave
            </button>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-950">
            {localStream ? (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-300">
                Your camera is off
              </div>
            )}
            <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-3 py-1 text-xs text-white">
              You · {session.yourRole}
            </span>
          </div>
          <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-950">
            {remoteStream ? (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-300">
                Waiting for your peer’s camera
              </div>
            )}
            <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-3 py-1 text-xs text-white">
              {session.peerName || 'Your peer'}
            </span>
          </div>
        </div>
        {callError && <p role="alert" className="mt-3 text-sm text-red-700">{callError}</p>}
      </section>

      <aside className="space-y-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-slate-900">
            <FaBrain className="text-violet-600" />
            <h2 className="font-semibold">AI referee</h2>
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-600">
            Follow-up prompts are visible only to the current interviewer.
          </p>
          {session.yourRole === 'interviewer' && (
            <button
              type="button"
              onClick={requestFollowUp}
              disabled={isRequestingPrompt}
              className="mt-4 w-full rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
            >
              {isRequestingPrompt ? 'Creating prompt...' : 'Get a private follow-up'}
            </button>
          )}
          {followUpPrompt && (
            <p className="mt-3 rounded-lg bg-violet-50 p-3 text-sm text-violet-900">
              {followUpPrompt}
            </p>
          )}

          {session.transcriptionEnabled ? (
            <>
              <p className="mt-4 text-xs leading-5 text-slate-600">
                Both participants opted in. Speech recognition can send transcript text to the AI service; the transcript is not saved after this session.
              </p>
              {!isTranscribing && (
                <button
                  type="button"
                  onClick={startTranscription}
                  disabled={!localStream}
                  className="mt-3 w-full rounded-lg border border-violet-200 px-3 py-2 text-sm font-semibold text-violet-800 hover:bg-violet-50 disabled:opacity-50"
                >
                  Start speech transcription
                </button>
              )}
              {isTranscribing && (
                <button
                  type="button"
                  onClick={stopTranscription}
                  className="mt-3 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Stop transcription
                </button>
              )}
            </>
          ) : (
            <p className="mt-4 text-xs leading-5 text-slate-600">
              Answer-specific AI feedback is off because both participants did not consent to transcription.
            </p>
          )}
          {transcriptionMessage && (
            <p role="status" className="mt-3 text-xs leading-5 text-slate-600">
              {transcriptionMessage}
            </p>
          )}
        </section>
      </aside>
    </div>
  )
}

export default PeerArenaCall
