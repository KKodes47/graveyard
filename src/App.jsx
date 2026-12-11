import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import IngestBridge from './components/IngestBridge.jsx'
import Shell from './components/Shell.jsx'
import { SessionProvider } from './store/SessionContext.jsx'
import Home from './pages/Home.jsx'
import Report from './pages/Report.jsx'
import Clean from './pages/Clean.jsx'
import Lists from './pages/Lists.jsx'
import Done from './pages/Done.jsx'
import Duplicates from './pages/Duplicates.jsx'
import Review from './pages/Review.jsx'
import Apply from './pages/Apply.jsx'
import Digest from './pages/Digest.jsx'
import Laid from './pages/Laid.jsx'
import Privacy from './pages/Privacy.jsx'
import Support from './pages/Support.jsx'

export default function App() {
  return (
    <SessionProvider>
      <BrowserRouter>
        <IngestBridge />
        <Shell>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/report" element={<Report />} />
            <Route path="/clean" element={<Clean />} />
            <Route path="/soon" element={<Lists kind="soon" />} />
            <Route path="/kept" element={<Lists kind="kept" />} />
            <Route path="/duplicates" element={<Duplicates />} />
            <Route path="/review" element={<Review />} />
            <Route path="/apply" element={<Apply />} />
            <Route path="/digest" element={<Digest />} />
            <Route path="/done" element={<Done />} />
            <Route path="/laid/:buried/:span" element={<Laid />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/support" element={<Support />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Shell>
      </BrowserRouter>
    </SessionProvider>
  )
}
