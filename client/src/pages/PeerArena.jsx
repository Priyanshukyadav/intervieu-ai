import React from 'react'
import { useNavigate } from 'react-router-dom'
import {
  FaArrowLeft,
  FaBrain,
  FaCheckCircle,
  FaClock,
  FaShieldAlt,
  FaUsers,
  FaVideo,
} from 'react-icons/fa'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'

const arenaSteps = [
  {
    icon: <FaUsers size={20} />,
    title: 'Meet another candidate',
    description:
      'Connect with another student who is also preparing for interviews and agree on what to practice.',
    accent: 'bg-sky-50 text-sky-600',
  },
  {
    icon: <FaVideo size={20} />,
    title: 'Practice face to face',
    description:
      'Use a live video room to take interviewer and candidate roles in a realistic peer mock interview.',
    accent: 'bg-emerald-50 text-emerald-600',
  },
  {
    icon: <FaBrain size={20} />,
    title: 'Get AI referee support',
    description:
      'A clearly disclosed AI co-pilot can keep time, offer private follow-up prompts to the interviewer, and share feedback with both peers.',
    accent: 'bg-violet-50 text-violet-600',
  },
]

function PeerArena() {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-[#f3f3f3]">
      <Navbar />

      <main className="px-6 py-12 md:py-16">
        <div className="mx-auto max-w-6xl">
          <button
            type="button"
            onClick={() => navigate('/upcoming')}
            className="mb-8 inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-5 py-2.5 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-50"
          >
            <FaArrowLeft size={13} />
            All upcoming features
          </button>

          <section className="relative overflow-hidden rounded-[32px] bg-[#101812] px-7 py-12 text-white shadow-xl md:px-14 md:py-16">
            <div className="absolute -right-20 -top-28 h-80 w-80 rounded-full bg-sky-500/20 blur-3xl" />
            <div className="relative max-w-3xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-sky-300/30 bg-sky-300/10 px-4 py-2 text-xs font-semibold tracking-[0.16em] text-sky-200">
                <FaClock size={12} />
                COMING SOON
              </span>
              <h1 className="mt-6 text-4xl font-semibold leading-tight md:text-6xl">
                Peer-to-Peer Mock Arena
              </h1>
              <p className="mt-5 max-w-2xl text-base leading-7 text-gray-300 md:text-lg">
                Practice by video with another student. A disclosed AI referee
                can help keep the session on track and support both peers.
              </p>
              <p className="mt-7 text-sm text-gray-400">
                This feature is being planned and is not available for live
                matching yet.
              </p>
            </div>
          </section>

          <section className="py-14 md:py-16">
            <div className="mx-auto mb-8 max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-sky-700">
                How the arena will work
              </p>
              <h2 className="mt-3 text-3xl font-semibold text-gray-900 md:text-4xl">
                Real practice with a helpful referee.
              </h2>
            </div>

            <div className="grid gap-5 md:grid-cols-3">
              {arenaSteps.map((step) => (
                <article
                  key={step.title}
                  className="rounded-3xl border border-gray-200 bg-white p-7 shadow-sm"
                >
                  <div className={`flex h-12 w-12 items-center justify-center rounded-2xl ${step.accent}`}>
                    {step.icon}
                  </div>
                  <h3 className="mt-5 text-xl font-semibold text-gray-900">
                    {step.title}
                  </h3>
                  <p className="mt-3 text-sm leading-6 text-gray-600">
                    {step.description}
                  </p>
                </article>
              ))}
            </div>
          </section>

          <section className="mb-12 rounded-3xl border border-sky-100 bg-sky-50 p-7 md:p-9">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-sky-700">
                <FaShieldAlt size={19} />
              </div>
              <div>
                <h2 className="text-xl font-semibold text-gray-900">
                  Clear AI and privacy information
                </h2>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-700">
                  The arena will explain when AI is involved and what information
                  it uses before a session begins. Recording, transcription, and
                  data-retention details will be shared before this feature
                  launches.
                </p>
              </div>
            </div>
          </section>

          <section className="flex flex-col items-start justify-between gap-5 rounded-3xl border border-gray-200 bg-white p-7 shadow-sm md:flex-row md:items-center md:px-9">
            <div>
              <h2 className="text-2xl font-semibold text-gray-900">
                Keep practicing while we build it.
              </h2>
              <p className="mt-2 text-sm text-gray-600">
                Try the AI interview tools already available.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/interview')}
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-emerald-600 px-6 py-3 font-semibold text-white transition hover:bg-emerald-700"
            >
              <FaCheckCircle />
              Start an AI interview
            </button>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  )
}

export default PeerArena
