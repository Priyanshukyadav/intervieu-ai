import React from 'react'
import { Route, Routes } from 'react-router-dom'
import Home from './pages/Home'
import Auth from './pages/Auth'
import { useEffect } from 'react'
import axios from 'axios'
import { useDispatch } from 'react-redux'
import { setUserData } from './redux/userSlice'
import InterviewPage from './pages/InterviewPage'
import InterviewHistory from './pages/InterviewHistory'
import Pricing from './pages/Pricing'
import InterviewReport from './pages/InterviewReport'
import UpcomingFeatures from './pages/UpcomingFeatures'
import PeerArena from './pages/PeerArena'

const defaultApiUrl = import.meta.env.DEV && typeof window !== "undefined"
  ? `${window.location.protocol}//${window.location.hostname}:8000`
  : "http://localhost:8000"
export const ServerUrl = (import.meta.env.VITE_API_URL || defaultApiUrl).replace(/\/$/, "")

function App() {

  const dispatch = useDispatch()
  useEffect(()=>{
    const getUser = async () => {
      try {
        const result = await axios.get(ServerUrl + "/api/user/current-user", {withCredentials:true})
        dispatch(setUserData(result.data))
      } catch (error) {
        console.log(error)
        dispatch(setUserData(null))
      }
    }
    getUser()

  },[dispatch])
  return (
    <Routes>
      <Route path='/' element={<Home/>}/>
      <Route path='/auth' element={<Auth/>}/>
      <Route path='/interview' element={<InterviewPage/>}/>
      <Route path='/history' element={<InterviewHistory/>}/>
      <Route path='/pricing' element={<Pricing/>}/>
      <Route path='/upcoming' element={<UpcomingFeatures/>}/>
      <Route path='/upcoming/peer-arena' element={<PeerArena/>}/>
      <Route path='/peer-arena' element={<PeerArena/>}/>
      <Route path='/peer-arena/invite/:inviteCode' element={<PeerArena/>}/>
      <Route path='/peer-arena/session/:sessionId' element={<PeerArena/>}/>
      <Route path='/report/:id' element={<InterviewReport/>}/>



    </Routes>
  )
}

export default App
