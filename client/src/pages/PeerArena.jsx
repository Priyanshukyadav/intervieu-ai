import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { io } from 'socket.io-client'
import {
  FaArrowLeft,
  FaBrain,
  FaClock,
  FaLink,
  FaUserFriends,
  FaVideo,
} from 'react-icons/fa'
import { ServerUrl } from '../App'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import PeerArenaCall from '../components/peer-arena/PeerArenaCall'

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0')
  const remainder = (seconds % 60).toString().padStart(2, '0')
  return `${minutes}:${remainder}`
}

function PeerArena() {
  const { inviteCode, sessionId } = useParams()
  const navigate = useNavigate()
  const { userData } = useSelector(state => state.user)
  const userId = userData?._id

  const [socket, setSocket] = useState(null)
  const [socketConnected, setSocketConnected] = useState(false)
  const [connectionError, setConnectionError] = useState('')
  const [phase, setPhase] = useState(sessionId ? 'connecting' : inviteCode ? 'invite' : 'setup')
  const [topic, setTopic] = useState('Software engineering')
  const [matchMode, setMatchMode] = useState('automatic')
  const [format, setFormat] = useState('swap')
  const [transcriptionConsent, setTranscriptionConsent] = useState(false)
  const [session, setSession] = useState(null)
  const [inviteUrl, setInviteUrl] = useState('')
  const [inviteCopied, setInviteCopied] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [transcriptionStatus, setTranscriptionStatus] = useState('')
  const [secondsRemaining, setSecondsRemaining] = useState(20 * 60)
  const socketRef = useRef(null)

  const updateSession = useCallback(data => {
    setSession(current => current ? { ...current, ...data } : data)
  }, [])

  useEffect(() => {
    if (!userId) return undefined

    const arenaSocket = io(ServerUrl, { withCredentials: true })
    socketRef.current = arenaSocket
    let isMounted = true

    const handleConnect = () => {
      if (!isMounted) return
      setSocket(arenaSocket)
      setSocketConnected(true)
      setConnectionError('')
    }
    const handleDisconnect = () => {
      if (!isMounted) return
      setSocketConnected(false)
    }
    const handleConnectError = connectError => {
      if (!isMounted) return
      setConnectionError(connectError.message === 'Authentication required.'
        ? 'Please sign in again to use the Peer Arena.'
        : 'Could not connect to the Peer Arena server. Please try again.')
    }
    const handleMatched = matchedSession => {
      setSession(matchedSession)
      setPhase('active')
      setNotice('A peer has joined your interview.')
      navigate(`/peer-arena/session/${matchedSession.sessionId}`, { replace: true })
    }
    const handleStarted = startedSession => {
      setSession(startedSession)
      setPhase('active')
      setNotice('')
      navigate(`/peer-arena/session/${startedSession.sessionId}`, { replace: true })
    }
    const handleRoundChanged = updatedSession => {
      updateSession(updatedSession)
      setNotice('Round two has started. Your interviewer and candidate roles have switched.')
    }
    const handleSessionCompleted = () => {
      setSession(current => current
        ? { ...current, status: 'completed', feedbackStatus: 'pending' }
        : current)
      setPhase('completed')
      setTranscriptionStatus('')
    }
    const handleFeedbackStatus = updatedSession => {
      updateSession(updatedSession)
      if (updatedSession.status === 'completed') {
        setPhase('completed')
      }
    }
    const handlePeerDisconnected = () => {
      setNotice('Your peer disconnected. Waiting for them to reconnect...')
    }
    const handlePeerReconnected = () => {
      setNotice('Your peer reconnected.')
    }
    const handleSessionCancelled = ({ reason } = {}) => {
      setSession(null)
      setPhase('setup')
      setError(reason === 'invite-expired'
        ? 'This invite expired before anyone joined.'
        : 'The invite host left before the session began.')
      navigate('/peer-arena', { replace: true })
    }

    arenaSocket.on('connect', handleConnect)
    arenaSocket.on('disconnect', handleDisconnect)
    arenaSocket.on('connect_error', handleConnectError)
    arenaSocket.on('arena:matched', handleMatched)
    arenaSocket.on('arena:session-started', handleStarted)
    arenaSocket.on('arena:round-changed', handleRoundChanged)
    arenaSocket.on('arena:session-completed', handleSessionCompleted)
    arenaSocket.on('arena:feedback-status', handleFeedbackStatus)
    arenaSocket.on('arena:peer-disconnected', handlePeerDisconnected)
    arenaSocket.on('arena:peer-reconnected', handlePeerReconnected)
    arenaSocket.on('arena:session-cancelled', handleSessionCancelled)

    return () => {
      isMounted = false
      arenaSocket.disconnect()
      socketRef.current = null
    }
  }, [navigate, updateSession, userId])

  useEffect(() => {
    const currentSocket = socket
    if (!socketConnected || !currentSocket || !sessionId) return

    currentSocket.timeout(10000).emit('arena:session-join', { sessionId }, (timeoutError, response) => {
      if (timeoutError || !response?.ok) {
        setError(response?.message || 'Could not open this peer arena session.')
        setPhase('setup')
        return
      }
      setSession(response.session)
      setPhase(response.session.status === 'active'
        ? 'active'
        : response.session.status === 'completed'
          ? 'completed'
          : 'waiting')
      if (response.session.inviteCode) {
        setInviteUrl(`${window.location.origin}/peer-arena/invite/${response.session.inviteCode}`)
      }
    })
  }, [sessionId, socket, socketConnected])

  useEffect(() => {
    if (phase !== 'active' || !session?.startedAt) return undefined

    const updateTimer = () => {
      const elapsed = Math.floor((Date.now() - new Date(session.startedAt).getTime()) / 1000)
      setSecondsRemaining(Math.max(0, session.durationSeconds - elapsed))
    }
    updateTimer()
    const timerId = setInterval(updateTimer, 1000)
    return () => clearInterval(timerId)
  }, [phase, session?.durationSeconds, session?.startedAt])

  const emitWithAck = useCallback((eventName, payload) => new Promise(resolve => {
    const currentSocket = socketRef.current
    if (!currentSocket?.connected) {
      resolve({ ok: false, message: 'Not connected to the Peer Arena server.' })
      return
    }
    const callback = (timeoutError, response) => {
      resolve(timeoutError
        ? { ok: false, message: 'The server did not respond. Please try again.' }
        : response)
    }
    if (payload === undefined) {
      currentSocket.timeout(10000).emit(eventName, callback)
    } else {
      currentSocket.timeout(10000).emit(eventName, payload, callback)
    }
  }), [])

  const startAutomaticMatch = async () => {
    setError('')
    setNotice('')
    setPhase('queueing')
    const response = await emitWithAck('arena:queue-join', {
      topic,
      format,
      transcriptionConsent,
    })
    if (!response?.ok) {
      setError(response?.message || 'Could not join the waiting queue.')
      setPhase('setup')
      return
    }
    if (response.status === 'queued') setPhase('queued')
    if (response.status === 'matched' && response.session) {
      setSession(response.session)
      setPhase('active')
      navigate(`/peer-arena/session/${response.session.sessionId}`, { replace: true })
    }
  }

  const createInvite = async () => {
    setError('')
    setNotice('')
    setPhase('queueing')
    const response = await emitWithAck('arena:invite-create', {
      topic,
      format,
      transcriptionConsent,
    })
    if (!response?.ok) {
      setError(response?.message || 'Could not create an invite.')
      setPhase('setup')
      return
    }
    setSession(response.session)
    setInviteUrl(response.inviteUrl)
    setPhase('waiting')
    navigate(`/peer-arena/session/${response.session.sessionId}`, { replace: true })
  }

  const acceptInvite = async () => {
    setError('')
    setPhase('connecting')
    const response = await emitWithAck('arena:invite-join', {
      inviteCode,
      options: { transcriptionConsent },
    })
    if (!response?.ok) {
      setError(response?.message || 'Could not join this invite.')
      setPhase('invite')
      return
    }
    setSession(response.session)
    setPhase('active')
    navigate(`/peer-arena/session/${response.session.sessionId}`, { replace: true })
  }

  const cancelQueue = async () => {
    const response = await emitWithAck('arena:queue-cancel')
    if (response?.status === 'matched' && response.session) {
      setSession(response.session)
      setPhase('active')
      setNotice('A peer has joined your interview.')
      navigate(`/peer-arena/session/${response.session.sessionId}`, { replace: true })
      return
    }
    if (!response?.ok) {
      setError(response?.message || 'Could not leave the waiting queue.')
      return
    }
    setPhase('setup')
    setNotice('')
  }

  const leaveSession = async () => {
    const response = await emitWithAck('arena:session-leave')
    if (!response?.ok) {
      setError(response?.message || 'Could not leave the peer arena session.')
      return
    }
    if (phase === 'active' && session) {
      setSession(current => current
        ? { ...current, status: 'completed', feedbackStatus: 'pending' }
        : current)
      setPhase('completed')
      setTranscriptionStatus('')
      return
    }

    setSession(null)
    setPhase('setup')
    setTranscriptionStatus('')
    setInviteUrl('')
    navigate('/peer-arena', { replace: true })
  }

  const copyInvite = async () => {
    if (!inviteUrl) return
    try {
      await navigator.clipboard.writeText(inviteUrl)
      setInviteCopied(true)
      setTimeout(() => setInviteCopied(false), 2000)
    } catch (clipboardError) {
      setError(clipboardError.message || 'Could not copy the invite link. Select and copy it manually.')
    }
  }

  const currentInviteUrl = inviteUrl || (
    session?.inviteCode
      ? `${window.location.origin}/peer-arena/invite/${session.inviteCode}`
      : ''
  )

  const sessionIsReady = socketConnected && Boolean(socket)

  return (
    <div className="min-h-screen bg-[#f3f3f3]">
      <Navbar />
      <main className="px-4 py-8 md:px-6 md:py-12">
        <div className="mx-auto max-w-6xl">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-5 py-2.5 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-50"
          >
            <FaArrowLeft size={13} />
            Home
          </button>

          <section className="mb-6 rounded-3xl bg-[#101812] px-6 py-8 text-white shadow-xl md:px-10">
            <div className="flex flex-wrap items-start justify-between gap-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-300">
                  Peer practice
                </p>
                <h1 className="mt-2 text-3xl font-semibold md:text-4xl">
                  Peer-to-Peer Mock Arena
                </h1>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-gray-300">
                  Practice with another candidate by video. The disclosed AI referee can keep time and privately help the current interviewer.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <FaClock className="text-sky-300" />
                  20-minute session
                </p>
                <p className="mt-1 text-xs text-gray-400">
                  No video is recorded or stored by the arena.
                </p>
              </div>
            </div>
          </section>

          {connectionError && (
            <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {connectionError}
            </p>
          )}
          {error && (
            <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="mb-4 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
              {notice}
            </p>
          )}

          {!userData ? (
            <section className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
              <FaUserFriends className="mx-auto text-3xl text-sky-600" />
              <h2 className="mt-3 text-xl font-semibold text-gray-900">Sign in to join the arena</h2>
              <p className="mt-2 text-sm text-gray-600">Peer matching and invitations are available to signed-in users.</p>
              <button
                type="button"
                onClick={() => navigate('/auth')}
                className="mt-5 rounded-full bg-sky-600 px-6 py-3 font-semibold text-white hover:bg-sky-700"
              >
                Sign in
              </button>
            </section>
          ) : !sessionIsReady ? (
            <section className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
              <p className="font-medium text-gray-800">Connecting to the Peer Arena...</p>
            </section>
          ) : phase === 'invite' ? (
            <section className="mx-auto max-w-2xl rounded-2xl border border-gray-200 bg-white p-6 shadow-sm md:p-8">
              <h2 className="text-2xl font-semibold text-gray-900">You’ve been invited to practice</h2>
              <p className="mt-2 text-sm leading-6 text-gray-600">
                This is a private invite from another candidate. The session lasts 20 minutes and opens your camera only after you join and give permission.
              </p>
              <label className="mt-6 flex items-start gap-3 rounded-xl border border-sky-100 bg-sky-50 p-4 text-sm leading-6 text-slate-700">
                <input
                  type="checkbox"
                  checked={transcriptionConsent}
                  onChange={event => setTranscriptionConsent(event.target.checked)}
                  className="mt-1 h-4 w-4 accent-sky-600"
                />
                <span>
                  I opt in to speech transcription for AI follow-ups and end-of-session feedback. My browser’s speech-recognition service may process audio, and transcript text is sent to the AI provider. Transcripts are kept in memory only for this session and are not saved.
                </span>
              </label>
              <button
                type="button"
                onClick={acceptInvite}
                disabled={!sessionIsReady}
                className="mt-5 w-full rounded-full bg-sky-600 px-6 py-3 font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                Accept invite and join
              </button>
            </section>
          ) : phase === 'setup' ? (
            <section className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
              <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm md:p-8">
                <h2 className="text-2xl font-semibold text-gray-900">Set up your practice</h2>
                <p className="mt-2 text-sm text-gray-600">Choose how to meet a peer and how you want to take turns.</p>

                <label htmlFor="arenaTopic" className="mt-6 block text-sm font-semibold text-gray-800">
                  Interview topic
                </label>
                <input
                  id="arenaTopic"
                  value={topic}
                  onChange={event => setTopic(event.target.value)}
                  maxLength={120}
                  className="mt-2 w-full rounded-xl border border-gray-200 px-4 py-3 outline-none focus:ring-2 focus:ring-sky-500"
                  placeholder="e.g. Frontend engineering"
                />

                <fieldset className="mt-6">
                  <legend className="text-sm font-semibold text-gray-800">How would you like to connect?</legend>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className={`cursor-pointer rounded-xl border p-4 ${matchMode === 'automatic' ? 'border-sky-500 bg-sky-50' : 'border-gray-200'}`}>
                      <input
                        type="radio"
                        name="matchMode"
                        value="automatic"
                        checked={matchMode === 'automatic'}
                        onChange={() => setMatchMode('automatic')}
                        className="sr-only"
                      />
                      <span className="font-semibold text-gray-900">Match with a candidate</span>
                      <span className="mt-1 block text-xs leading-5 text-gray-600">Join a queue for the same topic and session format.</span>
                    </label>
                    <label className={`cursor-pointer rounded-xl border p-4 ${matchMode === 'invite' ? 'border-sky-500 bg-sky-50' : 'border-gray-200'}`}>
                      <input
                        type="radio"
                        name="matchMode"
                        value="invite"
                        checked={matchMode === 'invite'}
                        onChange={() => setMatchMode('invite')}
                        className="sr-only"
                      />
                      <span className="font-semibold text-gray-900">Invite a friend</span>
                      <span className="mt-1 block text-xs leading-5 text-gray-600">Create a private link to share with your practice partner.</span>
                    </label>
                  </div>
                </fieldset>

                <fieldset className="mt-6">
                  <legend className="text-sm font-semibold text-gray-800">Interview roles</legend>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className={`cursor-pointer rounded-xl border p-4 ${format === 'swap' ? 'border-sky-500 bg-sky-50' : 'border-gray-200'}`}>
                      <input
                        type="radio"
                        name="arenaFormat"
                        value="swap"
                        checked={format === 'swap'}
                        onChange={() => setFormat('swap')}
                        className="sr-only"
                      />
                      <span className="font-semibold text-gray-900">Swap roles</span>
                      <span className="mt-1 block text-xs leading-5 text-gray-600">Switch interviewer and candidate at 10 minutes.</span>
                    </label>
                    <label className={`cursor-pointer rounded-xl border p-4 ${format === 'fixed' ? 'border-sky-500 bg-sky-50' : 'border-gray-200'}`}>
                      <input
                        type="radio"
                        name="arenaFormat"
                        value="fixed"
                        checked={format === 'fixed'}
                        onChange={() => setFormat('fixed')}
                        className="sr-only"
                      />
                      <span className="font-semibold text-gray-900">Keep roles fixed</span>
                      <span className="mt-1 block text-xs leading-5 text-gray-600">Practice one interviewer/candidate pairing for 20 minutes.</span>
                    </label>
                  </div>
                </fieldset>

                <label className="mt-6 flex items-start gap-3 rounded-xl border border-sky-100 bg-sky-50 p-4 text-sm leading-6 text-slate-700">
                  <input
                    type="checkbox"
                    checked={transcriptionConsent}
                    onChange={event => setTranscriptionConsent(event.target.checked)}
                    className="mt-1 h-4 w-4 accent-sky-600"
                  />
                  <span>
                    I opt in to speech transcription for AI follow-ups and end-of-session feedback. My browser’s speech-recognition service may process audio, and transcript text is sent to the AI provider. Transcripts are kept in memory only for this session and are not saved. Both peers must opt in.
                  </span>
                </label>

                <button
                  type="button"
                  onClick={matchMode === 'automatic' ? startAutomaticMatch : createInvite}
                  disabled={!sessionIsReady || !topic.trim() || phase === 'queueing'}
                  className="mt-6 w-full rounded-full bg-sky-600 px-6 py-3 font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {phase === 'queueing'
                    ? 'Setting up...'
                    : matchMode === 'automatic'
                      ? 'Find a practice partner'
                      : 'Create invite link'}
                </button>
              </div>

              <aside className="space-y-4">
                <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                  <h3 className="flex items-center gap-2 font-semibold text-gray-900">
                    <FaClock className="text-sky-600" />
                    Session timing
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-gray-600">
                    Sessions run for 20 minutes. If you choose to swap roles, each round is 10 minutes.
                  </p>
                </section>
                <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                  <h3 className="flex items-center gap-2 font-semibold text-gray-900">
                    <FaBrain className="text-violet-600" />
                    Disclosed AI referee
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-gray-600">
                    The referee keeps time, offers private interviewer prompts, and can prepare feedback when both peers consent to transcription.
                  </p>
                </section>
                <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                  <h3 className="flex items-center gap-2 font-semibold text-gray-900">
                    <FaVideo className="text-emerald-600" />
                    Camera privacy
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-gray-600">
                    Your camera and microphone start only after you choose to enable them. The arena does not record or store video.
                  </p>
                </section>
              </aside>
            </section>
          ) : phase === 'queueing' || phase === 'connecting' ? (
            <section className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
              <p className="font-medium text-gray-800">Connecting to the Peer Arena...</p>
            </section>
          ) : phase === 'queued' ? (
            <section className="mx-auto max-w-2xl rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
              <FaUserFriends className="mx-auto text-3xl text-sky-600" />
              <h2 className="mt-3 text-2xl font-semibold text-gray-900">Finding your practice partner</h2>
              <p className="mt-2 text-sm text-gray-600">We’ll connect you when another candidate with the same topic and format joins.</p>
              <button
                type="button"
                onClick={cancelQueue}
                className="mt-5 rounded-full border border-gray-300 px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                Cancel search
              </button>
            </section>
          ) : phase === 'waiting' && session ? (
            <section className="mx-auto max-w-2xl rounded-2xl border border-gray-200 bg-white p-6 shadow-sm md:p-8">
              <div className="flex items-center gap-3">
                <FaLink className="text-xl text-sky-600" />
                <div>
                  <h2 className="text-2xl font-semibold text-gray-900">Invite link ready</h2>
                  <p className="mt-1 text-sm text-gray-600">Share this link with one friend. It expires after 30 minutes.</p>
                </div>
              </div>
              <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                <input
                  readOnly
                  value={currentInviteUrl}
                  aria-label="Peer Arena invite link"
                  className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-gray-50 px-3 py-3 text-sm text-gray-700"
                />
                <button
                  type="button"
                  onClick={copyInvite}
                  className="rounded-xl bg-sky-600 px-5 py-3 text-sm font-semibold text-white hover:bg-sky-700"
                >
                  {inviteCopied ? 'Copied' : 'Copy link'}
                </button>
              </div>
              <p className="mt-4 text-sm text-gray-600">Waiting for your friend to join...</p>
              <button
                type="button"
                onClick={leaveSession}
                className="mt-5 rounded-full border border-gray-300 px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                Cancel invite
              </button>
            </section>
          ) : phase === 'active' && session ? (
            <>
              <section className="mb-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                <div>
                  <p className="text-sm font-semibold text-gray-900">{session.topic}</p>
                  <p className="mt-1 text-xs text-gray-600">
                    Round {session.round} of {session.format === 'swap' ? 2 : 1}
                    {' · '}You are the {session.yourRole}
                    {session.peerName ? ` · With ${session.peerName}` : ''}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-900 px-4 py-2 text-center text-white">
                  <p className="text-xs text-slate-300">Time remaining</p>
                  <p className="font-mono text-xl font-semibold">{formatTime(secondsRemaining)}</p>
                </div>
              </section>
              <PeerArenaCall
                key={session.sessionId}
                socket={socket}
                session={session}
                onLeave={leaveSession}
                onTranscriptionStatusChange={setTranscriptionStatus}
              />
              {transcriptionStatus && (
                <p className="mt-3 text-center text-xs text-gray-500">{transcriptionStatus}</p>
              )}
            </>
          ) : phase === 'completed' && session ? (
            <section className="mx-auto max-w-3xl rounded-2xl border border-gray-200 bg-white p-6 shadow-sm md:p-8">
              <h2 className="text-2xl font-semibold text-gray-900">Session complete</h2>
              <p className="mt-2 text-sm text-gray-600">{session.topic} · 20-minute peer practice</p>
              <div className="mt-6 rounded-xl bg-slate-50 p-5">
                <h3 className="font-semibold text-gray-900">Your AI referee feedback</h3>
                {session.feedbackStatus === 'pending' ? (
                  <p className="mt-2 text-sm text-gray-600">Preparing feedback from the opted-in transcript...</p>
                ) : session.feedbackStatus === 'ready' && session.feedback ? (
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-700">{session.feedback}</p>
                ) : session.feedbackStatus === 'failed' ? (
                  <p role="alert" className="mt-2 text-sm text-red-700">AI feedback could not be generated. Your session has still been saved.</p>
                ) : (
                  <p className="mt-2 text-sm leading-6 text-gray-600">
                    AI transcript feedback is unavailable because both participants did not consent to transcription or no transcript was captured.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={leaveSession}
                className="mt-6 rounded-full bg-sky-600 px-6 py-3 font-semibold text-white hover:bg-sky-700"
              >
                Return to the Peer Arena
              </button>
            </section>
          ) : (
            <section className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
              <p className="text-sm text-gray-600">This session is no longer available.</p>
              <button
                type="button"
                onClick={() => navigate('/peer-arena', { replace: true })}
                className="mt-4 rounded-full bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700"
              >
                Start a new session
              </button>
            </section>
          )}
        </div>
      </main>
      <Footer />
    </div>
  )
}

export default PeerArena
