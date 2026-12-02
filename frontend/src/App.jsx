import React, { useState, useEffect, useRef } from 'react';
import api, { setToken, getToken, streamSolve, errorMessage } from './api';
import {
  Bot, Lightbulb, TrendingUp, AlertTriangle, ChevronRight,
  Activity, Zap, MessageSquare, Plus, User, LogOut, Lock, Mail, CheckCircle, Settings, Upload, BookOpen, Sliders, Image as ImageIcon, X,
  Search, Grid, Code, Box, FolderPlus, Folder, Pin, ChevronDown, Sparkles, UserPlus, PanelRight, Mic, PanelLeft, Edit, Share2, Camera, HelpCircle, Trash2, Pencil
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { GoogleLogin } from '@react-oauth/google';
import AiMessage from './components/AiMessage';
import KnowledgePanel from './components/KnowledgePanel';

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState(null);

  const [authStep, setAuthStep] = useState(1); // 1: Email, 2: Login, 3: Register
  const [isLoadingAuth, setIsLoadingAuth] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [authError, setAuthError] = useState('');
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);

  // Main UI State
  const [problem, setProblem] = useState('');
  const [photo, setPhoto] = useState(null);
  const [selectedDomain, setSelectedDomain] = useState('Auto-Detect');
  const [loading, setLoading] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [messages, setMessages] = useState([]); // Array to hold conversation history
  const [history, setHistory] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);

  const [language, setLanguage] = useState('en-US'); // voice input language
  const [profileName, setProfileName] = useState('');
  const abortRef = useRef(null);

  const toAuthUser = (u) => ({
    name: u.name || 'User',
    initials: (u.name ? u.name.substring(0, 2) : 'US').toUpperCase(),
    role: 'Verified Member',
    email: u.email,
    picture: u.profilePic,
  });

  const clearSession = () => {
    abortRef.current?.abort();
    setToken(null);
    setIsAuthenticated(false);
    setUser(null);
    setProblem('');
    setPhoto(null);
    setMessages([]);
    setHistory([]);
    setActiveChatId(null);
    setLoading(false);
    setEmail('');
    setPassword('');
    setName('');
    setIsSignUp(false);
    setAuthStep(1);
  };

  const finishLogin = (data) => {
    setToken(data.token);
    setUser(toAuthUser(data.user));
    setIsAuthenticated(true);
    setPassword('');
  };

  useEffect(() => {
    localStorage.removeItem('omnisolve_user'); // legacy key from the old localStorage-only login
    const onUnauthorized = () => clearSession();
    window.addEventListener('omnisolve:unauthorized', onUnauthorized);
    if (getToken()) {
      // Never trust a stored profile: ask the server who this token belongs to.
      api.get('/auth/me')
        .then((res) => { setUser(toAuthUser(res.data.user)); setIsAuthenticated(true); })
        .catch(() => setToken(null));
    }
    return () => window.removeEventListener('omnisolve:unauthorized', onUnauthorized);
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      fetchHistory();
    }
  }, [isAuthenticated]);

  const validatePassword = (pwd) => {
    // Requires: 1 uppercase, 1 lowercase, 1 number, 1 special char, 8+ characters
    const r = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    return r.test(pwd);
  };

  const handleEmailCheck = async (e) => {
    e.preventDefault();
    if (!email) return;
    setAuthError('');
    setIsLoadingAuth(true);
    try {
      const res = await api.post('/auth/check-email', { email });
      if (res.data.exists) {
        setAuthStep(2);
        setIsSignUp(false);
      } else {
        setAuthStep(3);
        setIsSignUp(true);
      }
    } catch {
      setAuthError('Error checking email. Please try again.');
    }
    setIsLoadingAuth(false);
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError('');

    if (isSignUp && !validatePassword(password)) {
      setAuthError('Password must contain at least 8 characters, an uppercase letter, a lowercase letter, a number, and a special character.');
      return;
    }

    setIsLoadingAuth(true);
    try {
      const res = isSignUp
        ? await api.post('/auth/register', { name, email, password })
        : await api.post('/auth/login', { email, password });
      finishLogin(res.data);
    } catch (err) {
      setAuthError(errorMessage(err, isSignUp ? 'Registration failed.' : 'Invalid credentials.'));
    }
    setIsLoadingAuth(false);
  };

  const handleLogout = () => clearSession();

  const handleGoogleSuccess = async (credentialResponse) => {
    if (!credentialResponse.credential) return;
    try {
      // Send the signed Google ID token; the server verifies it. We never send a self-declared email.
      const res = await api.post('/auth/google-login', { credential: credentialResponse.credential });
      finishLogin(res.data);
    } catch (err) {
      setAuthError(errorMessage(err, 'Google Sign-In failed.'));
    }
  };

  const handleGoogleError = () => {
    setAuthError('Google Sign-In failed or was cancelled.');
  };

  const fetchHistory = async () => {
    try {
      const res = await api.get('/api/history');
      if (res.data.success) setHistory(res.data.data);
    } catch (err) {
      console.error('Failed to fetch history:', err);
    }
  };

  const handleSubmit = async () => {
    if (loading || (!problem.trim() && !photo)) return;

    const currentProblem = problem;
    const currentPhoto = photo;
    // Add the user's message and an empty assistant message that fills in as tokens stream.
    setMessages(prev => [
      ...prev,
      { role: 'user', content: currentProblem, photo: currentPhoto },
      { role: 'ai', streaming: true, content: { domain: selectedDomain === 'Auto-Detect' ? 'General' : selectedDomain, summary: '', confidence: null, sources: [] } },
    ]);
    setProblem('');
    setPhoto(null);
    setLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;
    const updateAi = (fn) => setMessages(prev => {
      if (!prev.length) return prev;
      const copy = [...prev];
      const i = copy.length - 1;
      copy[i] = { ...copy[i], content: fn(copy[i].content) };
      return copy;
    });

    try {
      const formData = new FormData();
      formData.append('question', currentProblem);
      formData.append('selectedDomain', selectedDomain);
      if (currentPhoto) formData.append('photo', currentPhoto);
      if (activeChatId) formData.append('chatId', activeChatId);

      await streamSolve({
        formData,
        signal: controller.signal,
        onMeta: (m) => { setActiveChatId(m.chatId); updateAi(c => ({ ...c, domain: m.domain, sources: m.sources })); },
        onToken: (t) => updateAi(c => ({ ...c, summary: c.summary + t })),
        onDone: (d) => updateAi(c => ({ ...c, confidence: d.confidence })),
      });
      setMessages(prev => prev.map(m => (m.streaming ? { ...m, streaming: false } : m)));
      await fetchHistory();
    } catch (err) {
      if (err.name === 'AbortError') return;
      setMessages(prev => {
        if (!prev.length) return prev;
        const copy = [...prev];
        const i = copy.length - 1;
        const old = copy[i].content;
        copy[i] = { role: 'ai', streaming: false, content: { ...old, domain: old.summary ? old.domain : 'System Error', summary: old.summary ? `${old.summary}\n\n⚠️ ${err.message}` : err.message || 'Something went wrong.' } };
        return copy;
      });
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  };

  const loadHistoryItem = async (item) => {
    abortRef.current?.abort();
    try {
      const res = await api.get(`/api/chats/${item._id}`);
      setActiveChatId(item._id);
      setSelectedDomain('Auto-Detect');
      setLoading(false);
      setMessages(res.data.data.messages.map(m =>
        m.role === 'user' ? { role: 'user', content: m.content, photo: m.photoName ? { name: m.photoName } : null } : m
      ));
    } catch (err) {
      console.error('Failed to load chat:', err);
    }
  };

  const renameChat = async (item, e) => {
    e.stopPropagation();
    const title = window.prompt('Rename chat', item.title);
    if (!title || !title.trim()) return;
    try {
      const res = await api.patch(`/api/chats/${item._id}`, { title: title.trim() });
      setHistory(h => h.map(c => (c._id === item._id ? { ...c, title: res.data.data.title } : c)));
    } catch (err) {
      alert(errorMessage(err));
    }
  };

  const deleteChat = async (item, e) => {
    e.stopPropagation();
    if (!window.confirm('Delete this chat permanently?')) return;
    try {
      await api.delete(`/api/chats/${item._id}`);
      setHistory(h => h.filter(c => c._id !== item._id));
      if (activeChatId === item._id) resetChat();
    } catch (err) {
      alert(errorMessage(err));
    }
  };

  const resetChat = () => {
    abortRef.current?.abort();
    setLoading(false);
    setProblem('');
    setMessages([]);
    setSelectedDomain('Auto-Detect');
    setActiveChatId(null);
  };

  const saveProfile = async () => {
    if (!profileName.trim()) return;
    try {
      const res = await api.patch('/auth/me', { name: profileName.trim() });
      setUser(u => ({ ...u, ...toAuthUser(res.data.user), picture: u.picture }));
      setShowProfileModal(false);
    } catch (err) {
      alert(errorMessage(err));
    }
  };

  const startVoiceRecording = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Your browser doesn't support speech recognition. Please use Google Chrome.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = language;

    recognition.onstart = () => {
      setIsRecording(true);
    };

    recognition.onresult = (event) => {
      let finalTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript;
        }
      }
      if (finalTranscript) {
        setProblem(prev => prev + (prev ? " " : "") + finalTranscript);
      }
    };

    recognition.onerror = (event) => {
      console.error("Speech recognition error", event.error);
      setIsRecording(false);
    };

    recognition.onend = () => {
      setIsRecording(false);
    };

    recognition.start();
  };

  if (!isAuthenticated) {
    return (
      <div className="login-wrapper">
        <motion.div
          className="glass-panel login-box"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          <h1>✨ OmniSolve AI</h1>
          <p style={{ color: 'var(--text-secondary)' }}>
            {isSignUp ? "Create your workspace today" : "Login to your intelligent workspace"}
          </p>

          <form className="login-form" onSubmit={authStep === 1 ? handleEmailCheck : handleAuth}>

            {/* ERROR MESSAGE */}
            {authError && (
              <div style={{ color: '#f87171', fontSize: '0.85rem', textAlign: 'left', marginTop: '-0.5rem', background: 'rgba(248, 113, 113, 0.1)', padding: '0.8rem', borderRadius: '4px', borderLeft: '3px solid #f87171' }}>
                <AlertTriangle size={16} style={{ display: 'inline', marginRight: '6px', verticalAlign: 'middle', marginTop: '-2px' }} />
                {authError}
              </div>
            )}

            {authStep === 1 && (
              <div style={{ position: 'relative' }}>
                <Mail size={18} style={{ position: 'absolute', left: '12px', top: '14px', color: 'var(--text-secondary)' }} />
                <input
                  type="email"
                  placeholder="Email Address"
                  className="auth-input"
                  style={{ paddingLeft: '2.5rem' }}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            )}

            {authStep === 3 && (
              <div style={{ position: 'relative' }}>
                <User size={18} style={{ position: 'absolute', left: '12px', top: '14px', color: 'var(--text-secondary)' }} />
                <input
                  type="text"
                  placeholder="Full Name"
                  className="auth-input"
                  style={{ paddingLeft: '2.5rem' }}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
            )}

            {(authStep === 2 || authStep === 3) && (
              <div style={{ position: 'relative' }}>
                <Lock size={18} style={{ position: 'absolute', left: '12px', top: '14px', color: 'var(--text-secondary)' }} />
                <input
                  type="password"
                  placeholder={authStep === 3 ? "Create Password" : "Password"}
                  className="auth-input"
                  style={{ paddingLeft: '2.5rem' }}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            )}

            <button type="submit" className="submit-btn" style={{ marginTop: '0.5rem' }} disabled={isLoadingAuth}>
              {isLoadingAuth ? "Loading..." : (authStep === 1 ? "Continue" : (authStep === 3 ? "Create Account" : "Access Dashboard"))}
            </button>

            {(authStep === 2 || authStep === 3) && (
              <div style={{ marginTop: '1rem', fontSize: '0.85rem', color: 'var(--text-secondary)', textAlign: 'center', cursor: 'pointer' }} onClick={() => { setAuthStep(1); setAuthError(''); }}>
                &larr; Use a different email
              </div>
            )}
          </form>

          <div style={{ display: 'flex', alignItems: 'center', margin: '1.5rem 0' }}>
            <div style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.1)', height: '1px' }}></div>
            <span style={{ margin: '0 1rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Or continue with</span>
            <div style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.1)', height: '1px' }}></div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1rem' }}>
            <GoogleLogin
              onSuccess={handleGoogleSuccess}
              onError={handleGoogleError}
              theme="filled_black"
              shape="rectangular"
              text={isSignUp ? "signup_with" : "signin_with"}
            />
          </div>

          {/* Removed the mode toggler entirely since it's dynamic now */}
        </motion.div>
      </div>
    );
  } return (
    <div className="app-container-gpt">
      {/* Settings Modal */}
      <AnimatePresence>
        {showSettingsModal && (
          <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setShowSettingsModal(false)}>
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="glass-panel" style={{ width: '400px', maxWidth: '90%', padding: '2rem', background: '#212121', border: '1px solid #424242' }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', borderBottom: '1px solid #333', paddingBottom: '1rem' }}>
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}><Settings size={20} color="var(--accent-primary)" /> Settings</h3>
                <X size={20} style={{ cursor: 'pointer', color: '#888' }} onClick={() => setShowSettingsModal(false)} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', color: '#888', marginBottom: '0.5rem' }}>Voice input language</label>
                  <select className="domain-select" style={{ background: '#2f2f2f' }} value={language} onChange={(e) => setLanguage(e.target.value)}>
                    <option value="en-US">English</option>
                    <option value="hi-IN">हिन्दी (Hindi)</option>
                    <option value="gu-IN">ગુજરાતી (Gujarati)</option>
                  </select>
                </div>
                <button
                  onClick={handleLogout}
                  className="submit-btn"
                  style={{ marginTop: '1rem', background: 'rgba(248, 113, 113, 0.1)', color: '#f87171', border: '1px solid rgba(248, 113, 113, 0.2)' }}
                >
                  <LogOut size={16} /> Log Out
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Profile Modal */}
      <AnimatePresence>
        {showProfileModal && (
          <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setShowProfileModal(false)}>
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="glass-panel" style={{ width: '480px', maxWidth: '90%', padding: '2rem', background: '#212121', border: '1px solid #424242' }} onClick={(e) => e.stopPropagation()}>
              <h3 style={{ margin: '0 0 2rem 0', fontWeight: '500', fontSize: '20px' }}>Edit profile</h3>

              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '2rem' }}>
                <div style={{ width: '110px', height: '110px', borderRadius: '50%', background: '#8ba39f', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '42px', fontWeight: '400', color: '#fff', position: 'relative' }}>
                  {user.picture ? (
                    <img src={user.picture} alt="profile" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                  ) : (
                    user.initials
                  )}
                  <div style={{ position: 'absolute', bottom: '0', right: '0', background: '#2f2f2f', border: '2px solid #212121', borderRadius: '50%', padding: '6px', display: 'flex', cursor: 'pointer', color: '#ececec' }}>
                    <Camera size={16} />
                  </div>
                </div>
              </div>

              <div style={{ background: '#1c1c1c', border: '1px solid #333', borderRadius: '8px', padding: '8px 12px', marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '11px', color: '#ececec', marginBottom: '4px', fontWeight: '500' }}>Display name</label>
                <input type="text" value={profileName} onChange={(e) => setProfileName(e.target.value)} maxLength={80} style={{ background: 'transparent', border: 'none', outline: 'none', color: '#ececec', width: '100%', fontSize: '15px' }} />
              </div>



              <div style={{ fontSize: '13px', color: '#888', textAlign: 'center', marginBottom: '2rem', padding: '0 10px', lineHeight: '1.5' }}>
                Your profile helps people recognize you. Your name and username are also used in the OmniSolve app.
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                <button onClick={() => setShowProfileModal(false)} style={{ background: 'transparent', border: '1px solid #555', padding: '10px 20px', borderRadius: '24px', color: '#fff', fontSize: '15px', cursor: 'pointer', fontWeight: '500', transition: 'background 0.2s' }} onMouseEnter={(e) => e.target.style.background = '#2f2f2f'} onMouseLeave={(e) => e.target.style.background = 'transparent'}>Cancel</button>
                <button onClick={saveProfile} style={{ background: '#fff', border: 'none', padding: '10px 20px', borderRadius: '24px', color: '#000', fontSize: '15px', cursor: 'pointer', fontWeight: '500' }}>Save</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside className="sidebar-gpt">
        <div className="sidebar-top-gpt">
          <div className="sidebar-header-gpt">
            <div className="icon-btn-gpt" style={{ padding: '6px', color: '#8b5cf6', display: 'flex', gap: '8px', alignItems: 'center', opacity: 1 }}>
              <Bot size={22} />
              <span style={{ fontWeight: '600', fontSize: '15px', color: '#fff' }}>OmniSolve</span>
            </div>
            <div className="icon-btn-gpt" style={{ padding: '6px' }}>
              <PanelLeft size={20} />
            </div>
          </div>

          <div className="sidebar-nav-gpt">
            <div className="nav-item-gpt" onClick={resetChat} style={{ background: 'rgba(255,255,255,0.05)', marginBottom: '16px' }}>
              <Edit size={16} />
              <span style={{ fontSize: '14px', fontWeight: '500' }}>New Analysis</span>
            </div>

            <div className="sidebar-section-gpt" style={{ marginTop: '0' }}>
              <div className="section-title-gpt" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                Recent History
              </div>
              {history.length === 0 ? (
                <div style={{ color: '#888', fontSize: '12px', padding: '0 12px' }}>
                  No previous analyses found.
                </div>
              ) : (
                history.map((item, i) => (
                  <div
                    key={item._id || i}
                    className={`nav-item-gpt ${(activeChatId === item._id || activeChatId === item.original_query) ? 'active' : ''}`}
                    onClick={() => loadHistoryItem(item)}
                    style={{ position: 'relative', background: (activeChatId === item._id || activeChatId === item.original_query) ? '#2f2f2f' : 'transparent' }}
                  >
                    <MessageSquare size={14} style={{ flexShrink: 0, opacity: 0.6 }} />
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', fontSize: '13px', flex: 1 }}>
                      {item.title}
                    </span>
                    <Pencil size={13} style={{ flexShrink: 0, opacity: 0.5, cursor: 'pointer' }} onClick={(e) => renameChat(item, e)} />
                    <Trash2 size={13} style={{ flexShrink: 0, opacity: 0.5, cursor: 'pointer' }} onClick={(e) => deleteChat(item, e)} />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <KnowledgePanel />

        <div className="sidebar-footer-gpt" style={{ position: 'relative' }} onClick={() => setShowProfileMenu(!showProfileMenu)}>
          {user.picture ? (
            <img src={user.picture} alt="profile" className="avatar-gpt" style={{ objectFit: 'cover' }} />
          ) : (
            <div className="avatar-gpt">{user.initials}</div>
          )}
          <div style={{ flex: 1, fontSize: '14px', fontWeight: '500', color: '#ececec', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {user.name}
          </div>

          <AnimatePresence>
            {showProfileMenu && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} style={{ position: 'absolute', bottom: '100%', left: '0', width: '240px', background: '#212121', border: '1px solid #333', borderRadius: '12px', padding: '8px', margin: '8px 12px', zIndex: 100, color: '#ececec', boxShadow: '0 4px 12px rgba(0,0,0,0.5)', display: 'flex', flexDirection: 'column' }} onClick={(e) => e.stopPropagation()}>

                <div style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', gap: '12px', borderBottom: '1px solid #333', paddingBottom: '12px', marginBottom: '8px' }}>
                  {user.picture ? (
                    <img src={user.picture} alt="profile" className="avatar-gpt" style={{ width: '36px', height: '36px', objectFit: 'cover' }} />
                  ) : (
                    <div className="avatar-gpt" style={{ width: '36px', height: '36px', background: '#9ca3af' }}>{user.initials}</div>
                  )}
                  <div style={{ flex: 1, overflow: 'hidden' }}>
                    <div style={{ fontWeight: '500', fontSize: '14px', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{user.name}</div>
                    <div style={{ fontSize: '12px', color: '#888' }}>{user.email || 'Member'}</div>
                  </div>
                </div>

                <div className="profile-menu-item" style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer', fontSize: '14px' }} onClick={handleLogout}>
                  <Plus size={18} style={{ color: '#ececec' }} /> <span>Add another account</span>
                </div>

                <div style={{ height: '1px', background: '#333', margin: '8px 0' }}></div>

                <div className="profile-menu-item" style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer', fontSize: '14px' }} onClick={() => { setShowProfileMenu(false); setProfileName(user.name); setShowProfileModal(true); }}>
                  <User size={18} style={{ color: '#ececec' }} /> <span>Profile</span>
                </div>
                <div className="profile-menu-item" style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer', fontSize: '14px' }} onClick={() => { setShowProfileMenu(false); setShowSettingsModal(true); }}>
                  <Settings size={18} style={{ color: '#ececec' }} /> <span>Settings</span>
                </div>

                <div style={{ height: '1px', background: '#333', margin: '8px 0' }}></div>

                <div className="profile-menu-item" style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', fontSize: '14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}><HelpCircle size={18} style={{ color: '#ececec' }} /> <span>Help</span></div>
                  <ChevronRight size={16} style={{ opacity: 0.5 }} />
                </div>

                <div className="profile-menu-item" style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer', fontSize: '14px' }} onClick={handleLogout}>
                  <LogOut size={18} style={{ color: '#ececec' }} /> <span>Log out</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </aside>

      {/* Main Area */}
      <main className="main-gpt" style={{ position: 'relative' }}>
        <header className="topbar-gpt">
          <div className="topbar-left-gpt">
            <select
              className="topbar-select"
              style={{ background: 'transparent', border: 'none', color: '#ececec', fontSize: '16px', fontWeight: '600', cursor: 'pointer', padding: 0, outline: 'none' }}
              value={selectedDomain}
              onChange={(e) => setSelectedDomain(e.target.value)}
            >
              <option value="Auto-Detect">Auto-Detect Domain</option>
              <option value="Agriculture">Agriculture & Farming</option>
              <option value="Business">Business & Operations</option>
              <option value="Health">Health & Wellness</option>
              <option value="Education">Education & Learning</option>
              <option value="Technology">Technology Space</option>
            </select>
          </div>
          <div className="topbar-center-gpt">
          </div>
          <div className="topbar-right-gpt" style={{ display: 'flex', gap: '16px', color: '#ececec' }}>
            <div
              className="icon-btn-gpt"
              style={{ border: '1px solid #424242', padding: '6px 14px', borderRadius: '18px', display: 'flex', gap: '8px', alignItems: 'center', fontSize: '14px', fontWeight: '500', cursor: 'pointer', opacity: 1 }}
              onClick={() => {
                if (navigator.share) {
                  navigator.share({ title: 'OmniSolve Chat', url: window.location.href }).catch(console.error);
                } else {
                  navigator.clipboard.writeText(window.location.href);
                  alert("Page link copied to clipboard!");
                }
              }}
            >
              <Share2 size={16} /> Share
            </div>
          </div>
        </header>

        <div className="center-content-gpt" style={{ padding: '2rem 2rem 140px 2rem', justifyContent: messages.length > 0 ? 'flex-start' : 'center', height: '100%', overflowY: 'auto' }}>
          {messages.length === 0 ? (
            <h1 className="center-title-gpt">What are you solving, {user.name ? user.name.split(' ')[0] : 'there'}?</h1>
          ) : (
            <div style={{ width: '100%', maxWidth: '800px', margin: '0 auto' }}>
              {messages.map((msg, index) => (
                <div key={index} style={{ marginBottom: '2rem' }}>
                  {msg.role === 'user' ? (
                    /* User Prompt */
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <div style={{ background: '#2f2f2f', padding: '12px 18px', borderRadius: '18px 18px 0 18px', maxWidth: '80%', color: '#ececec', fontSize: '15px' }}>
                        {msg.content || "Image Analysis Request"}
                        {msg.photo && (
                          <div style={{ marginTop: '8px', fontSize: '12px', color: '#c4b5fd', background: 'rgba(139, 92, 246, 0.1)', padding: '4px 8px', borderRadius: '6px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <ImageIcon size={14} /> {msg.photo.name}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    /* AI Response */
                    (msg.content && (msg.content.summary || !msg.streaming)) && (
                      <div style={{ display: 'flex', gap: '16px' }}>
                        <div className="avatar-gpt" style={{ flexShrink: 0, width: '32px', height: '32px' }}><Bot size={18} /></div>
                        <div style={{ flex: 1, minWidth: 0, paddingTop: '4px' }}>
                          <AiMessage content={msg.content} streaming={msg.streaming} />
                        </div>
                      </div>
                    )
                  )}
                </div>
              ))}

              {loading && !messages[messages.length - 1]?.content?.summary && (
                <div style={{ display: 'flex', gap: '16px', marginBottom: '2rem' }}>
                  <div className="avatar-gpt" style={{ flexShrink: 0, width: '32px', height: '32px' }}><Bot size={18} /></div>
                  <div style={{ flex: 1, minWidth: 0, paddingTop: '4px' }}>
                    <div className="loader" style={{ borderColor: 'rgba(255,255,255,0.1)', borderTopColor: '#8b5cf6' }}></div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Floating Input Box at the Bottom */}
        <div style={{ position: 'absolute', bottom: '2rem', left: '0', width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', pointerEvents: 'none' }}>
          <div style={{ width: '100%', maxWidth: '720px', pointerEvents: 'auto', padding: '0 1rem', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            {photo && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginBottom: '8px', background: 'rgba(139, 92, 246, 0.2)', padding: '0.4rem 0.8rem', borderRadius: '8px', border: '1px solid rgba(139, 92, 246, 0.3)', color: '#c4b5fd', alignSelf: 'flex-start', marginLeft: '2rem' }}>
                <ImageIcon size={14} />
                <span style={{ fontSize: '0.8rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '200px' }}>{photo.name}</span>
                <X size={14} style={{ cursor: 'pointer' }} onClick={() => setPhoto(null)} />
              </div>
            )}

            <div className="input-box-gpt" style={{ maxWidth: '100%', width: '100%' }}>
              <div style={{ position: 'relative' }}>
                <input type="file" id="photo-upload-bottom" accept="image/*" style={{ display: 'none' }} onChange={(e) => { if (e.target.files[0]) setPhoto(e.target.files[0]) }} />
                <label htmlFor="photo-upload-bottom" className="icon-btn-gpt" style={{ color: '#ececec', opacity: 0.5 }}>
                  <Plus size={20} />
                </label>
              </div>

              <input
                type="text"
                placeholder="Describe reality, engineer solutions..."
                className="input-gpt"
                value={problem}
                onChange={(e) => setProblem(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit(); }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  className="icon-btn-gpt"
                  style={{ color: isRecording ? '#ef4444' : '#ececec', opacity: isRecording ? 1 : 0.5, transition: 'all 0.2s', outline: 'none' }}
                  onClick={startVoiceRecording}
                >
                  {isRecording ? (
                    <motion.div animate={{ scale: [1, 1.2, 1] }} transition={{ repeat: Infinity, duration: 1.2 }}>
                      <Mic size={20} />
                    </motion.div>
                  ) : (
                    <Mic size={20} />
                  )}
                </button>
                <button
                  className="icon-btn-gpt"
                  style={{ background: problem || photo ? '#ececec' : 'rgba(255,255,255,0.1)', borderRadius: '50%', padding: '6px', color: problem || photo ? '#171717' : '#ececec', opacity: problem || photo ? 1 : 0.8, transition: 'all 0.2s' }}
                  onClick={handleSubmit}
                  disabled={loading || (!problem && !photo)}
                >
                  <Activity size={16} />
                </button>
              </div>
            </div>
            <div style={{ fontSize: '11px', color: '#666', marginTop: '12px' }}>
              OmniSolve AI can make mistakes. Check critical predictions.
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
