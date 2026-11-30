// Blackhole Examination Application Engine & Student Educational Portal

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/[&<>"']/g, m => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[m]));
}

class BlackholeApp {
  constructor() {
    this.tests = [];
    this.currentTest = null;
    this.currentQIndex = 0;
    this.userAnswers = {}; // { qIndex: { selected: 'A', status: 'answered', marked: false, timeSpent: 0 } }
    this.timerInterval = null;
    this.timeRemaining = 0; // seconds
    this.totalDurationSeconds = 0;
    this.language = 'bilingual';
    this.calcValue = '0';
    this.calcResetOnNext = false;
    this.solFilter = 'all';

    // Auth & Multi-tenant State: invalidate legacy auto-login session
    if (localStorage.getItem('cgl_auth_token')) {
      localStorage.removeItem('cgl_auth_token');
    }
    this.token = localStorage.getItem('cgl_session_v3') || null;
    this.currentUser = null;
    this.pendingTestId = null;
    this.pendingResumeTestId = null;
    this.activeProgressMap = {};
    this.historyData = [];
    this.materialsLoaded = false;
    this.currentStudyTab = 'ga';
    this.userNotes = [];
    this.testFilter = 'all';
    this.testSearchQuery = '';
    this.fontSizeLevel = 0;
    this.currentZoom = parseFloat(localStorage.getItem('cgl_ui_zoom')) || 1.0;
    this.bookmarkedQuestions = {};
    this.loadBookmarks();

    this.init();
  }

  async init() {
    this.applyZoom();
    this.setupFullscreenEvents();
    await this.checkAuth();
    await this.loadAllProgress();
    await this.loadTestsList();
    await this.loadHistory();
    this.setupGlobalEvents();
  }

  getAuthHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }
    return headers;
  }

  setupGlobalEvents() {
    document.addEventListener('click', (e) => {
      const wrap = document.getElementById('candidateProfileWrap');
      const drop = document.getElementById('profileDropdown');
      if (wrap && drop && !wrap.contains(e.target)) {
        drop.style.display = 'none';
      }

      const fModal = document.getElementById('founderModal');
      if (fModal && e.target === fModal) {
        this.closeFounderModal();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeFounderModal();
        this.closeLeaderboardModal();
      }
    });
  }

  // --- Authentication & User Management ---
  async checkAuth() {
    let authed = false;
    if (this.token) {
      try {
        const res = await fetch('/api/auth/me', { headers: this.getAuthHeaders() });
        const data = await res.json();
        if (data.authenticated && data.user) {
          this.currentUser = data.user;
          authed = true;
        } else {
          this.currentUser = null;
          this.token = null;
          localStorage.removeItem('cgl_session_v3');
        }
      } catch (e) {
        console.error('Auth verification error:', e);
        this.currentUser = null;
        this.token = null;
        localStorage.removeItem('cgl_session_v3');
      }
    } else {
      this.currentUser = null;
    }
    this.updateUserInterface();
  }

  updateUserInterface() {
    const guestControls = document.getElementById('authGuestControls');
    const profileWrap = document.getElementById('candidateProfileWrap');
    const clearHistoryBtn = document.getElementById('btnClearHistory');

    if (this.currentUser) {
      if (guestControls) guestControls.style.display = 'none';
      if (profileWrap) profileWrap.style.display = 'block';

      // Display candidate's real name used when logging in
      const displayName = (this.currentUser && this.currentUser.full_name) 
        ? this.currentUser.full_name.trim() 
        : 'Candidate';

      const initials = displayName
        .split(' ')
        .filter(Boolean)
        .map(n => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase() || 'CA';

      const elAvatar = document.getElementById('candidateAvatar');
      if (elAvatar) elAvatar.innerText = initials;
      const elName = document.getElementById('candidateName');
      if (elName) elName.innerText = displayName;
      const elExam = document.getElementById('candidateExam');
      if (elExam) elExam.innerText = this.currentUser.target_exam || 'SSC CGL 2026';

      const elDropName = document.getElementById('dropUserName');
      if (elDropName) elDropName.innerText = displayName;
      const elDropEmail = document.getElementById('dropUserEmail');
      if (elDropEmail) elDropEmail.innerText = this.currentUser.email || '';
      const elDropRole = document.getElementById('dropUserRole');
      if (elDropRole) elDropRole.innerText = (this.currentUser.role || 'STUDENT').toUpperCase();

      const welcomeStrip = document.getElementById('candidateWelcomeStrip');
      const welcomeName = document.getElementById('welcomeCandidateName');
      if (welcomeStrip && welcomeName) {
        welcomeStrip.style.display = 'flex';
        welcomeName.innerText = displayName;
      }

      // Exam Sidebar & Instructions Candidate Cards
      const elExamAvatar = document.getElementById('examCandidateAvatar');
      if (elExamAvatar) elExamAvatar.innerText = initials;
      const elExamName = document.getElementById('examCandidateName');
      if (elExamName) elExamName.innerText = displayName;
      const elExamExam = document.getElementById('examCandidateExam');
      if (elExamExam) elExamExam.innerText = this.currentUser.target_exam || 'SSC CGL Mains 2026';

      const elInstAvatar = document.getElementById('instCandidateAvatar');
      if (elInstAvatar) elInstAvatar.innerText = initials;
      const elInstName = document.getElementById('instCandidateName');
      if (elInstName) elInstName.innerText = displayName;
      const elInstExam = document.getElementById('instCandidateExam');
      if (elInstExam) elInstExam.innerText = this.currentUser.target_exam || 'SSC CGL Mains 2026';

      if (clearHistoryBtn) clearHistoryBtn.style.display = (this.historyData && this.historyData.length > 0) ? 'inline-block' : 'none';
    } else {
      if (guestControls) guestControls.style.display = 'flex';
      if (profileWrap) profileWrap.style.display = 'none';
      if (clearHistoryBtn) clearHistoryBtn.style.display = 'none';
      const welcomeStrip = document.getElementById('candidateWelcomeStrip');
      if (welcomeStrip) welcomeStrip.style.display = 'none';

      const elExamName = document.getElementById('examCandidateName');
      if (elExamName) elExamName.innerText = 'Candidate (Guest)';
      const elInstName = document.getElementById('instCandidateName');
      if (elInstName) elInstName.innerText = 'Candidate (Guest)';
    }

    if (this.tests && this.tests.length > 0) {
      this.renderTestCards();
    }
  }

  toggleProfileDropdown(forceState) {
    const drop = document.getElementById('profileDropdown');
    if (!drop) return;
    if (typeof forceState === 'boolean') {
      drop.style.display = forceState ? 'block' : 'none';
    } else {
      drop.style.display = drop.style.display === 'block' ? 'none' : 'block';
    }
  }

  openAuthModal(tab = 'otp', infoMessage = null) {
    const modal = document.getElementById('authModal');
    if (modal) modal.style.display = 'flex';
    this.switchAuthTab(tab);
    const alertBox = document.getElementById('authAlertBox');
    if (alertBox) {
      if (infoMessage) {
        alertBox.className = 'auth-alert info';
        alertBox.innerText = infoMessage;
        alertBox.style.display = 'block';
      } else {
        alertBox.style.display = 'none';
      }
    }
  }

  closeAuthModal() {
    const modal = document.getElementById('authModal');
    if (modal) modal.style.display = 'none';
  }

  switchAuthTab(tab) {
    const otpTab = document.getElementById('authTabOtp');
    const loginTab = document.getElementById('authTabLogin');
    const regTab = document.getElementById('authTabRegister');
    const otpForm = document.getElementById('otpAuthForm');
    const loginForm = document.getElementById('loginForm');
    const regForm = document.getElementById('registerForm');
    const title = document.getElementById('authModalTitle');

    [otpTab, loginTab, regTab].forEach(t => t && t.classList.remove('active'));
    [otpForm, loginForm, regForm].forEach(f => f && (f.style.display = 'none'));

    if (tab === 'otp') {
      if (otpTab) otpTab.classList.add('active');
      if (otpForm) otpForm.style.display = 'block';
      if (title) title.innerText = 'Mobile / Gmail OTP Sign In';
    } else if (tab === 'login') {
      if (loginTab) loginTab.classList.add('active');
      if (loginForm) loginForm.style.display = 'block';
      if (title) title.innerText = 'Student Password Sign In';
    } else {
      if (regTab) regTab.classList.add('active');
      if (regForm) regForm.style.display = 'block';
      if (title) title.innerText = 'Create Student Account';
    }
  }

  async sendAuthOtp(isResend = false) {
    const input = document.getElementById('otpIdentifierInput');
    const identifier = input ? input.value.trim() : '';
    const alertBox = document.getElementById('authAlertBox');

    if (!identifier) {
      if (alertBox) {
        alertBox.className = 'auth-alert error';
        alertBox.innerText = 'Please enter your 10-digit mobile number or Gmail address.';
        alertBox.style.display = 'block';
      }
      return;
    }

    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier })
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        if (alertBox) {
          alertBox.className = 'auth-alert error';
          alertBox.innerText = data.error || 'Failed to send OTP code.';
          alertBox.style.display = 'block';
        }
        return;
      }

      this.currentOtpIdentifier = identifier;
      const targetDisp = document.getElementById('otpTargetDisplay');
      if (targetDisp) targetDisp.innerText = identifier;

      const stepSend = document.getElementById('otpStepSend');
      const stepVerify = document.getElementById('otpStepVerify');
      if (stepSend) stepSend.style.display = 'none';
      if (stepVerify) stepVerify.style.display = 'block';

      if (alertBox) {
        alertBox.className = 'auth-alert success';
        alertBox.innerText = data.message || `OTP code sent to ${identifier}!`;
        alertBox.style.display = 'block';
      }

      if (data.otp) {
        const codeInput = document.getElementById('otpCodeInput');
        if (codeInput && !codeInput.value) codeInput.value = data.otp;
      }

      const codeInput = document.getElementById('otpCodeInput');
      if (codeInput) codeInput.focus();
    } catch (e) {
      if (alertBox) {
        alertBox.className = 'auth-alert error';
        alertBox.innerText = 'Network error while requesting OTP.';
        alertBox.style.display = 'block';
      }
    }
  }

  resetOtpStep() {
    const stepSend = document.getElementById('otpStepSend');
    const stepVerify = document.getElementById('otpStepVerify');
    if (stepSend) stepSend.style.display = 'block';
    if (stepVerify) stepVerify.style.display = 'none';
    const alertBox = document.getElementById('authAlertBox');
    if (alertBox) alertBox.style.display = 'none';
  }

  async handleOtpSubmit(e) {
    e.preventDefault();
    const identifier = this.currentOtpIdentifier || (document.getElementById('otpIdentifierInput') ? document.getElementById('otpIdentifierInput').value.trim() : '');
    const otp = document.getElementById('otpCodeInput') ? document.getElementById('otpCodeInput').value.trim() : '';
    const fullName = document.getElementById('otpFullNameInput') ? document.getElementById('otpFullNameInput').value.trim() : '';
    const alertBox = document.getElementById('authAlertBox');

    if (!otp || otp.length < 4) {
      if (alertBox) {
        alertBox.className = 'auth-alert error';
        alertBox.innerText = 'Please enter the 6-digit OTP code.';
        alertBox.style.display = 'block';
      }
      return;
    }

    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier,
          otp,
          full_name: fullName || undefined,
          target_exam: 'SSC CGL Mains 2026'
        })
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        if (alertBox) {
          alertBox.className = 'auth-alert error';
          alertBox.innerText = data.error || 'Invalid OTP code.';
          alertBox.style.display = 'block';
        }
        return;
      }

      this.token = data.token;
      this.currentUser = data.user;
      localStorage.setItem('cgl_session_v3', this.token);
      if (this.currentUser.email) localStorage.setItem('cgl_candidate_email', this.currentUser.email);
      if (this.currentUser.full_name) localStorage.setItem('cgl_candidate_name', this.currentUser.full_name);
      this.updateUserInterface();
      this.closeAuthModal();
      await this.loadAllProgress();
      await this.loadHistory();
      this.renderTestCards();

      const welcomeName = this.currentUser.full_name || 'Candidate';
      alert(`Welcome to Blackhole, ${welcomeName}!`);
    } catch (e) {
      if (alertBox) {
        alertBox.className = 'auth-alert error';
        alertBox.innerText = 'Network error during OTP verification.';
        alertBox.style.display = 'block';
      }
    }
  }

  async handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    const alertBox = document.getElementById('authAlertBox');

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json();
      if (data.error) {
        alertBox.className = 'auth-alert error';
        alertBox.innerText = data.error;
        alertBox.style.display = 'block';
        return;
      }
      this.token = data.token;
      this.currentUser = data.user;
      localStorage.setItem('cgl_session_v3', this.token);
      if (this.currentUser.email) localStorage.setItem('cgl_candidate_email', this.currentUser.email);
      if (this.currentUser.full_name) localStorage.setItem('cgl_candidate_name', this.currentUser.full_name);
      this.updateUserInterface();
      this.closeAuthModal();
      await this.loadAllProgress();
      await this.loadHistory();
      this.renderTestCards();
      if (this.pendingTestId) {
        const testToStart = this.pendingTestId;
        this.pendingTestId = null;
        await this.selectTest(testToStart);
      } else {
        const welcomeName = this.currentUser.full_name || 'Candidate';
        alert(`Welcome back, ${welcomeName}!`);
      }
    } catch (err) {
      alertBox.className = 'auth-alert error';
      alertBox.innerText = 'Network error while logging in.';
      alertBox.style.display = 'block';
    }
  }

  async handleRegister(e) {
    e.preventDefault();
    const full_name = document.getElementById('regFullName').value.trim();
    const email = document.getElementById('regEmail').value.trim();
    const target_exam = document.getElementById('regTargetExam').value;
    const password = document.getElementById('regPassword').value;
    const alertBox = document.getElementById('authAlertBox');

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name, email, target_exam, password })
      });
      const data = await res.json();
      if (data.error) {
        alertBox.className = 'auth-alert error';
        alertBox.innerText = data.error;
        alertBox.style.display = 'block';
        return;
      }
      this.token = data.token;
      this.currentUser = data.user;
      localStorage.setItem('cgl_session_v3', this.token);
      if (this.currentUser.email) localStorage.setItem('cgl_candidate_email', this.currentUser.email);
      if (this.currentUser.full_name) localStorage.setItem('cgl_candidate_name', this.currentUser.full_name);
      this.updateUserInterface();
      this.closeAuthModal();
      await this.loadAllProgress();
      await this.loadHistory();
      this.renderTestCards();
      if (this.pendingTestId) {
        const testToStart = this.pendingTestId;
        this.pendingTestId = null;
        await this.selectTest(testToStart);
      } else if (data.already_existed) {
        const welcomeName = this.currentUser.full_name || 'Candidate';
        alert(`Welcome back, ${welcomeName}! You already had an account, so you were logged in directly.`);
      } else {
        alert(`Account created successfully! Welcome, ${this.currentUser.full_name}!`);
      }
    } catch (err) {
      alertBox.className = 'auth-alert error';
      alertBox.innerText = 'Network error while registering.';
      alertBox.style.display = 'block';
    }
  }

  async logoutUser() {
    if (confirm('Are you sure you want to log out?')) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: this.getAuthHeaders(),
          body: JSON.stringify({ token: this.token })
        });
      } catch (e) {}
      this.token = null;
      this.currentUser = null;
      this.activeProgressMap = {};
      localStorage.removeItem('cgl_session_v3');
      localStorage.removeItem('cgl_auth_token');
      this.updateUserInterface();
      this.toggleProfileDropdown(false);
      this.renderTestCards();
      this.showDashboard();
      this.loadHistory();
    }
  }

  // --- Candidate Profile Management ---
  async openCandidateProfileModal() {
    if (!this.currentUser) {
      this.openAuthModal('otp', 'Please sign in with your Mobile number or Gmail to view your profile.');
      return;
    }

    const modal = document.getElementById('candidateProfileModal');
    if (!modal) return;
    modal.style.display = 'flex';

    // Populate profile modal components
    const avatar = document.getElementById('profModalAvatar');
    const nameDisp = document.getElementById('profModalName');
    const emailDisp = document.getElementById('profModalEmail');
    const roleBadge = document.getElementById('profModalRoleBadge');
    const createdDisp = document.getElementById('profModalCreated');

    const nameInput = document.getElementById('profInputName');
    const examSelect = document.getElementById('profSelectExam');
    const emailInput = document.getElementById('profInputEmail');
    const mobileInput = document.getElementById('profInputMobile');

    const statTests = document.getElementById('profStatTests');
    const statAvg = document.getElementById('profStatAvgScore');
    const statAcc = document.getElementById('profStatAccuracy');

    const emailBadge = document.getElementById('profEmailStatusBadge');
    const mobileBadge = document.getElementById('profMobileStatusBadge');

    const u = this.currentUser;
    const initials = (u.full_name || 'CA').split(' ').filter(Boolean).map(n => n[0]).slice(0, 2).join('').toUpperCase();
    if (avatar) avatar.innerText = initials || 'CA';
    if (nameDisp) nameDisp.innerText = u.full_name || 'Candidate';
    if (emailDisp) emailDisp.innerText = u.email || '—';
    if (roleBadge) roleBadge.innerText = (u.role || 'STUDENT').toUpperCase();
    if (createdDisp) createdDisp.innerText = (u.created_at || '2026').substring(0, 10);

    if (nameInput) nameInput.value = u.full_name || '';
    if (examSelect) examSelect.value = u.target_exam || 'SSC CGL 2026';
    if (emailInput) emailInput.value = u.email || '';
    if (mobileInput) mobileInput.value = u.mobile || '';

    // History statistics
    if (statTests) statTests.innerText = this.historyData ? this.historyData.length : 0;
    if (this.historyData && this.historyData.length > 0) {
      const totalAccuracy = this.historyData.reduce((acc, h) => acc + (h.accuracy || 0), 0);
      const avgAcc = Math.round(totalAccuracy / this.historyData.length);
      if (statAcc) statAcc.innerText = `${avgAcc}%`;

      const totalScores = this.historyData.reduce((acc, h) => acc + (h.score || 0), 0);
      const totalMax = this.historyData.reduce((acc, h) => acc + (h.maxMarks || 75), 0);
      const avgScorePercent = Math.round((totalScores / (totalMax || 1)) * 100);
      if (statAvg) statAvg.innerText = `${avgScorePercent}%`;
    } else {
      if (statAcc) statAcc.innerText = '0%';
      if (statAvg) statAvg.innerText = '0%';
    }

    // Refresh profile details directly from database API
    try {
      const res = await fetch('/api/user/profile', { headers: this.getAuthHeaders() });
      if (res.ok) {
        const prof = await res.json();
        if (prof) {
          if (nameInput) nameInput.value = prof.full_name || '';
          if (examSelect) examSelect.value = prof.target_exam || 'SSC CGL 2026';
          if (emailInput) emailInput.value = prof.email || '';
          if (mobileInput) mobileInput.value = prof.mobile || '';
          if (emailBadge) {
            emailBadge.innerText = prof.email ? '✓ Verified' : 'Unverified';
            emailBadge.style.background = prof.email ? '#dcfce7' : '#fee2e2';
            emailBadge.style.color = prof.email ? '#15803d' : '#991b1b';
          }
          if (mobileBadge) {
            const isMobVer = Boolean(prof.mobile_verified);
            mobileBadge.innerText = isMobVer ? '✓ Verified' : (prof.mobile ? '⚠️ Not Verified' : 'Not Provided');
            mobileBadge.style.background = isMobVer ? '#dcfce7' : '#fef3c7';
            mobileBadge.style.color = isMobVer ? '#15803d' : '#b45309';
          }
        }
      }
    } catch(e){}
  }

  closeCandidateProfileModal() {
    const modal = document.getElementById('candidateProfileModal');
    if (modal) modal.style.display = 'none';
    const alertBox = document.getElementById('profileAlertBox');
    if (alertBox) alertBox.style.display = 'none';
    const wrap = document.getElementById('profMobileOtpWrap');
    if (wrap) wrap.style.display = 'none';
  }

  async sendProfileMobileOtp() {
    const mobileInput = document.getElementById('profInputMobile');
    const mobile = mobileInput ? mobileInput.value.trim() : '';
    const alertBox = document.getElementById('profileAlertBox');

    if (!mobile || mobile.length < 10) {
      if (alertBox) {
        alertBox.className = 'auth-alert error';
        alertBox.innerText = 'Please enter a valid 10-digit mobile number.';
        alertBox.style.display = 'block';
      }
      return;
    }

    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: mobile })
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        if (alertBox) {
          alertBox.className = 'auth-alert error';
          alertBox.innerText = data.error || 'Failed to send OTP to mobile.';
          alertBox.style.display = 'block';
        }
        return;
      }

      this.pendingMobileToVerify = mobile;
      const wrap = document.getElementById('profMobileOtpWrap');
      if (wrap) wrap.style.display = 'block';

      if (data.otp) {
        const inp = document.getElementById('profMobileOtpInput');
        if (inp) inp.value = data.otp;
      }

      if (alertBox) {
        alertBox.className = 'auth-alert success';
        alertBox.innerText = `6-digit OTP code sent to ${mobile}! Enter below to verify.`;
        alertBox.style.display = 'block';
      }
    } catch(e) {
      if (alertBox) {
        alertBox.className = 'auth-alert error';
        alertBox.innerText = 'Network error while sending OTP.';
        alertBox.style.display = 'block';
      }
    }
  }

  async confirmProfileMobileOtp() {
    const mobile = this.pendingMobileToVerify || (document.getElementById('profInputMobile') ? document.getElementById('profInputMobile').value.trim() : '');
    const otp = document.getElementById('profMobileOtpInput') ? document.getElementById('profMobileOtpInput').value.trim() : '';
    const alertBox = document.getElementById('profileAlertBox');

    if (!otp) {
      if (alertBox) {
        alertBox.className = 'auth-alert error';
        alertBox.innerText = 'Please enter the 6-digit OTP code.';
        alertBox.style.display = 'block';
      }
      return;
    }

    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: mobile, otp })
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        if (alertBox) {
          alertBox.className = 'auth-alert error';
          alertBox.innerText = data.error || 'Invalid OTP code.';
          alertBox.style.display = 'block';
        }
        return;
      }

      // Mark mobile verified in profile
      await fetch('/api/user/profile', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ mobile: mobile })
      });

      const badge = document.getElementById('profMobileStatusBadge');
      if (badge) {
        badge.innerText = '✓ Verified';
        badge.style.background = '#dcfce7';
        badge.style.color = '#15803d';
      }
      const wrap = document.getElementById('profMobileOtpWrap');
      if (wrap) wrap.style.display = 'none';

      if (alertBox) {
        alertBox.className = 'auth-alert success';
        alertBox.innerText = 'Mobile number verified successfully!';
        alertBox.style.display = 'block';
      }
    } catch(e) {
      if (alertBox) {
        alertBox.className = 'auth-alert error';
        alertBox.innerText = 'Network error while verifying OTP.';
        alertBox.style.display = 'block';
      }
    }
  }

  async handleSaveProfile(e) {
    e.preventDefault();
    const fullName = document.getElementById('profInputName').value.trim();
    const targetExam = document.getElementById('profSelectExam').value;
    const email = document.getElementById('profInputEmail').value.trim();
    const mobile = document.getElementById('profInputMobile').value.trim();
    const alertBox = document.getElementById('profileAlertBox');

    try {
      const res = await fetch('/api/user/profile', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({
          full_name: fullName,
          target_exam: targetExam,
          email: email,
          mobile: mobile
        })
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        if (alertBox) {
          alertBox.className = 'auth-alert error';
          alertBox.innerText = data.error || 'Failed to update profile.';
          alertBox.style.display = 'block';
        }
        return;
      }

      if (data.profile) {
        this.currentUser = { ...this.currentUser, ...data.profile };
      } else {
        this.currentUser.full_name = fullName;
        this.currentUser.target_exam = targetExam;
        if (email) this.currentUser.email = email;
        if (mobile) this.currentUser.mobile = mobile;
      }

      localStorage.setItem('cgl_candidate_name', this.currentUser.full_name);
      if (this.currentUser.email) localStorage.setItem('cgl_candidate_email', this.currentUser.email);
      this.updateUserInterface();

      if (alertBox) {
        alertBox.className = 'auth-alert success';
        alertBox.innerText = 'Profile details saved successfully!';
        alertBox.style.display = 'block';
      }

      setTimeout(() => {
        this.closeCandidateProfileModal();
      }, 1200);
    } catch(e) {
      if (alertBox) {
        alertBox.className = 'auth-alert error';
        alertBox.innerText = 'Network error while saving profile.';
        alertBox.style.display = 'block';
      }
    }
  }

  // --- Views Navigation Helpers ---
  hideAllViews() {
    document.body.classList.remove('in-exam');
    const views = ['dashboardView', 'instructionsView', 'testInterfaceView', 'resultView', 'historyView', 'studyMaterialsView'];
    views.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
    const headerTestInfo = document.getElementById('headerTestInfo');
    const headerTimer = document.getElementById('headerTimerSection');
    const calcBtn = document.getElementById('calcBtn');
    const langSelect = document.getElementById('langSelectorWrap');
    const navLinks = document.getElementById('tbNavLinks');
    if (headerTestInfo) headerTestInfo.style.display = 'none';
    if (headerTimer) headerTimer.style.display = 'none';
    if (calcBtn) calcBtn.style.display = 'none';
    if (langSelect) langSelect.style.display = 'none';
    if (navLinks) navLinks.style.display = 'flex';

    const examTools = ['btnQuestionPaper', 'btnExamInstructions', 'fontControlWrap', 'btnPauseTest', 'btnFullscreen'];
    examTools.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
  }

  toggleExamGuide() {
    const el = document.getElementById('examGuideBody');
    const btn = document.getElementById('btnGuideToggle');
    if (el) {
      const isHidden = (el.style.display === 'none');
      el.style.display = isHidden ? 'block' : 'none';
      if (btn) btn.innerText = isHidden ? '▲ Collapse Guide' : '▼ Expand Syllabus Guide';
    }
  }

  toggleMobilePalette() {
    const sidebar = document.querySelector('.palette-sidebar');
    if (sidebar) {
      sidebar.classList.toggle('mobile-open');
      if (sidebar.classList.contains('mobile-open')) {
        sidebar.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }

  setActiveNav(linkId) {
    document.querySelectorAll('.nav-link-btn').forEach(btn => btn.classList.remove('active'));
    const target = document.getElementById(linkId);
    if (target) target.classList.add('active');
  }

  showDashboard() {
    this.stopTimer();
    this.hideAllViews();
    document.getElementById('dashboardView').style.display = 'block';
    this.setActiveNav('navLinkTests');
    this.loadAllProgress();
    this.loadHistory();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async showHistoryView() {
    this.stopTimer();
    this.hideAllViews();
    document.getElementById('historyView').style.display = 'block';
    this.setActiveNav('navLinkHistory');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    await this.renderHistory();
  }

  async showStudyMaterialsView(subTab = 'ga') {
    this.stopTimer();
    this.hideAllViews();
    document.getElementById('studyMaterialsView').style.display = 'block';
    this.setActiveNav('navLinkMaterials');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (!this.materialsLoaded) {
      await this.loadStudyMaterials();
    }
    this.switchStudyTab(subTab);
  }

  showAdminView() {
    this.showDashboard();
  }

  // --- Tests List & Dashboard Metrics ---
  async loadTestsList() {
    try {
      const res = await fetch('/api/tests');
      this.tests = await res.json();
      this.renderTestCards();
      const badge = document.getElementById('testListCountBadge');
      if (badge) badge.innerText = `${this.tests.length} Tests Available`;
      const navBadge = document.getElementById('navTestCountBadge');
      if (navBadge) navBadge.innerText = this.tests.length;
      const catCountAll = document.getElementById('catCountAll');
      if (catCountAll) catCountAll.innerText = this.tests.length;
      const statTotal = document.getElementById('statTotalTests');
      if (statTotal) statTotal.innerText = this.tests.length;
    } catch (err) {
      console.error('Error loading tests:', err);
    }
  }

  setTestFilter(filter) {
    this.testFilter = filter;
    document.querySelectorAll('.tb-cat-tab').forEach(b => b.classList.remove('active'));
    const tabEl = document.getElementById(`filterTab_${filter}`);
    if (tabEl) tabEl.classList.add('active');
    this.renderTestCards();
  }

  setTestViewMode(mode) {
    this.testViewMode = mode === 'list' ? 'list' : 'grid';
    try { localStorage.setItem('cgl_test_view_mode', this.testViewMode); } catch (e) {}
    this.renderTestCards();
  }

  handleTestSearch(query) {
    this.testSearchQuery = query;
    this.renderTestCards();
  }

  getComprehensiveTestDesc(t) {
    const descMap = {
      'cgl-mains-mock-01': 'Comprehensive Tier-2 Full Length Mock • Arithmetic, Algebra, Geometry, Trigonometry, Mensuration 3D & DI • 25 High-Frequency TCS Questions',
      'cgl-mains-mock-02': 'Arithmetic Super Mock • Percentage, Profit & Loss, SI/CI, Ratio & Proportion, Time & Work, Speed Time Distance & Mixtures',
      'cgl-mains-mock-03': 'Advance Mathematics Mock • High-Yield Algebraic Identities, Quadratic Equations, Trigonometric Equations & Heights & Distances',
      'cgl-mains-mock-04': 'Geometry & Mensuration 2D/3D Mock • Circles, Triangles, Tangents, Cylinders, Cones, Spheres & Prism-Pyramids',
      'cgl-mains-mock-05': 'Algebra & Number System Super Mock • Polynomials, Remainder Theorem, Surds & Indices, Linear Equations & Sequences',
      'cgl-mains-mock-06': 'Trigonometry & Coordinate Geometry Mock • Minima-Maxima, Trigonometric Values, Straight Lines & Distance Formulas',
      'cgl-mains-mock-07': 'Modern Maths, Statistics & DI Mock • Mean, Median, Mode, Standard Deviation, Variance, Probability & Data Interpretation',
      'cgl-mains-mock-08': 'Speed & Calculation Booster Mock • Rapid-fire Tier-2 Questions to train 30-Second Calculation Instincts & Options Elimination',
      'cgl-mains-mock-09': 'Hard Shifts Simulator Mock • Multi-Concept Complex Problems modeled on the Most Challenging 2023-2024 Tier-2 Shifts',
      'cgl-mains-mock-10': 'Ultimate All-India Benchmark Mock • Full-Syllabus Standard Benchmark Mock Test to evaluate Final AIR and Percentile'
    };
    return descMap[t.id] || t.subtitle || '25 Standard Tier-2 Questions with TCS Marking (+3/-1) & Step-by-Step Bilingual Solutions';
  }

  renderTestCards() {
    const grid = document.getElementById('testListGrid');
    if (!grid) return;
    grid.innerHTML = '';

    const viewMode = this.testViewMode || (localStorage.getItem('cgl_test_view_mode') || 'grid');
    grid.classList.toggle('list-view', viewMode === 'list');
    const gridBtn = document.getElementById('viewModeGridBtn');
    const listBtn = document.getElementById('viewModeListBtn');
    if (gridBtn) gridBtn.classList.toggle('active', viewMode !== 'list');
    if (listBtn) listBtn.classList.toggle('active', viewMode === 'list');

    const filter = this.testFilter || 'all';
    const query = (this.testSearchQuery || '').toLowerCase().trim();

    // Update in-progress count in tab
    let inProgCount = 0;
    this.tests.forEach(t => { if (this.getActiveTestProgress(t.id)) inProgCount++; });
    const progTabEl = document.getElementById('catCountProgress');
    if (progTabEl) progTabEl.innerText = inProgCount;

    // Update attempted count in tab
    let attemptedCount = 0;
    this.tests.forEach(t => {
      const atts = (this.historyData || []).filter(h => h.testId === t.id);
      if (atts.length > 0) attemptedCount++;
    });
    const attTabEl = document.getElementById('catCountAttempted');
    if (attTabEl) attTabEl.innerText = attemptedCount;
    const allTabEl = document.getElementById('catCountAll');
    if (allTabEl) allTabEl.innerText = this.tests.length;
    const navCountEl = document.getElementById('navTestCountBadge');
    if (navCountEl) navCountEl.innerText = this.tests.length;
    const setCount = (id, fn) => { const el = document.getElementById(id); if (el) el.innerText = this.tests.filter(fn).length; };
    setCount('catCountMocks', t => t.category !== 'Shift-Wise PYQ');
    setCount('catCountMathsPyq', t => t.id.startsWith('shift-pyq-'));
    setCount('catCountGsPyq', t => t.id.startsWith('gs-pyq-'));
    setCount('catCountEngPyq', t => t.id.startsWith('eng-pyq-'));
    setCount('catCountReasPyq', t => t.id.startsWith('reas-pyq-'));

    let filteredTests = this.tests.filter((t, idx) => {
      const hasProg = !!this.getActiveTestProgress(t.id);
      const isFree = (t.id === 'cgl-mains-mock-01' || idx === 0);
      const testAttempts = (this.historyData || []).filter(h => h.testId === t.id);
      const isAttempted = testAttempts.length > 0;

      if (filter === 'free') {
        if (!isFree) return false;
      } else if (filter === 'inprogress') {
        if (!hasProg) return false;
      } else if (filter === 'attempted') {
        if (!isAttempted) return false;
      } else if (filter === 'tier2') {
        if (t.category === 'Shift-Wise PYQ') return false;
      } else if (filter === 'maths_pyq') {
        if (!t.id.startsWith('shift-pyq-')) return false;
      } else if (filter === 'gs_pyq') {
        if (!t.id.startsWith('gs-pyq-')) return false;
      } else if (filter === 'eng_pyq') {
        if (!t.id.startsWith('eng-pyq-')) return false;
      } else if (filter === 'reas_pyq') {
        if (!t.id.startsWith('reas-pyq-')) return false;
      } else if (filter === 'shiftwise') {
        if (t.category !== 'Shift-Wise PYQ') return false;
      }

      if (query) {
        const titleMatch = (t.title || '').toLowerCase().includes(query);
        const subMatch = (t.subtitle || '').toLowerCase().includes(query);
        if (!titleMatch && !subMatch) return false;
      }
      return true;
    });

    if (filteredTests.length === 0) {
      grid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 48px 20px; background: #fff; border-radius: 12px; border: 1px solid #e2e8f0;">
          <div style="font-size: 40px; margin-bottom: 12px;">🔍</div>
          <h3 style="font-size: 18px; color: #1e293b; margin-bottom: 6px;">No Mock Tests Found</h3>
          <p style="color: #64748b; font-size: 14px;">Try selecting a different filter or clearing your search keywords.</p>
          <button class="btn tb-btn-start" onclick="app.setTestFilter('all')" style="margin-top: 14px;">View All Mock Tests</button>
        </div>
      `;
      return;
    }

    filteredTests.forEach((t, idx) => {
      const card = document.createElement('div');
      card.className = 'test-card tb-card';
      const hasProgress = !!this.getActiveTestProgress(t.id);
      const isFree = (t.id === 'cgl-mains-mock-01' || idx === 0);
      const testAttempts = (this.historyData || []).filter(h => h.testId === t.id);
      const isAttempted = testAttempts.length > 0;
      const latestAttempt = isAttempted ? testAttempts[testAttempts.length - 1] : null;
      const bestAttempt = isAttempted ? [...testAttempts].sort((a, b) => (b.score || 0) - (a.score || 0))[0] : null;

      let actionHtml = '';
      if (!this.currentUser) {
        actionHtml = `<button class="btn tb-btn-start" onclick="app.selectTest('${t.id}')" style="display:inline-flex; align-items:center; gap:6px;"><span>🔒</span> Sign In to Start</button>`;
      } else if (hasProgress) {
        actionHtml = `
          <div style="display:flex; gap:8px; width:100%; justify-content:flex-end; align-items:center;">
            <button class="btn btn-outline" onclick="app.promptRestartTest('${t.id}')" style="color:#dc2626; border-color:#fca5a5; font-size:12px; padding:6px 12px; display:inline-flex; align-items:center; gap:4px;" title="Reset progress and start over from 25:00">
              <span>🔄</span> Restart
            </button>
            <button class="btn tb-btn-start" onclick="app.resumeTest('${t.id}')" style="font-size:12px; padding:7px 16px; display:inline-flex; align-items:center; gap:6px;">
              <span>▶️</span> Resume Test
            </button>
          </div>
        `;
      } else if (isAttempted) {
        actionHtml = `
          <div style="display:flex; gap:8px; width:100%; justify-content:flex-end; align-items:center;">
            <button class="tb-btn-solutions" onclick="app.viewAttemptFromHistoryByTestId('${t.id}')" title="Review questions and step-by-step solutions">
              <span>📊</span> Solutions
            </button>
            <button class="btn tb-btn-start" onclick="app.selectTest('${t.id}')" style="font-size:12px; padding:7px 14px; display:inline-flex; align-items:center; gap:5px;">
              <span>🔄</span> Re-attempt
            </button>
          </div>
        `;
      } else {
        actionHtml = `<button class="btn tb-btn-start" onclick="app.selectTest('${t.id}')">Start Now</button>`;
      }

      const attemptSummaryHtml = isAttempted ? `
        <div class="test-attempted-summary-strip">
          <div class="att-summary-item">
            <span class="att-summary-lbl">Your Best Score:</span>
            <strong class="att-summary-val">${bestAttempt.score} / ${bestAttempt.maxMarks || 75}</strong>
          </div>
          <div class="att-summary-item">
            <span class="att-summary-lbl">Accuracy:</span>
            <strong class="att-summary-val">${bestAttempt.accuracy || 0}%</strong>
          </div>
        </div>
      ` : '';

      let catBadgeHtml = `<span class="tb-badge-tier2-card">TIER-2 FULL MOCK</span>`;
      if (isFree) {
        catBadgeHtml = `<span class="tb-badge-free-card">FREE TEST</span>`;
      } else if (t.id.startsWith('shift-pyq-')) {
        catBadgeHtml = `<span class="tb-badge-tier2-card" style="background:#eff6ff; color:#1d4ed8;">📐 MATHS PYQ</span>`;
      } else if (t.id.startsWith('gs-pyq-')) {
        catBadgeHtml = `<span class="tb-badge-tier2-card" style="background:#ecfdf5; color:#047857;">🌍 GS PYQ</span>`;
      } else if (t.id.startsWith('eng-pyq-')) {
        catBadgeHtml = `<span class="tb-badge-tier2-card" style="background:#fdf4ff; color:#a21caf;">📖 ENGLISH PYQ</span>`;
      } else if (t.id.startsWith('reas-pyq-')) {
        catBadgeHtml = `<span class="tb-badge-tier2-card" style="background:#fff7ed; color:#c2410c;">🧠 REASONING PYQ</span>`;
      }

      card.innerHTML = `
        <div class="test-card-top">
          <div class="tb-card-badges-row">
            ${catBadgeHtml}
            <span class="tb-badge-lang">🌐 English, हिन्दी</span>
            ${isAttempted ? `<span class="tb-badge-attempted">✅ ATTEMPTED${testAttempts.length > 1 ? ` (${testAttempts.length}x)` : ''}</span>` : ''}
            ${hasProgress ? `<span class="tb-badge-in-progress">⏱️ IN PROGRESS</span>` : ''}
          </div>
          <h3 class="test-card-title">${t.title}</h3>
          <p class="test-card-desc">${this.getComprehensiveTestDesc(t)}</p>
        </div>

        <div class="tb-card-specs-row">
          <span class="tb-spec-item">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
            <strong>${t.numQuestions}</strong> Qs
          </span>
          <span class="tb-spec-dot">•</span>
          <span class="tb-spec-item">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
            <strong>${t.numQuestions * (t.marksPerQuestion || 3)}</strong> Marks
          </span>
          <span class="tb-spec-dot">•</span>
          <span class="tb-spec-item">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
            <strong>${t.durationMinutes}</strong> Mins
          </span>
        </div>

        ${attemptSummaryHtml}

        <div class="tb-card-features">
          <div class="tb-feat-bullet">✓ Latest 2025-26 TCS Tier-2 Pattern</div>
          <div class="tb-feat-bullet">✓ Step-by-Step Bilingual Solution & 15s Speed Trick</div>
          <div class="tb-feat-bullet">✓ Live All India Rank & Topic-wise Percentile</div>
        </div>

        <div class="test-card-actions tb-card-footer">
          <span class="test-past-score">${isAttempted ? `<strong style="color:#15803d;">✓ Completed (${testAttempts.length} Attempt${testAttempts.length > 1 ? 's' : ''})</strong>` : '+3.0 Correct / -1.0 Wrong'}</span>
          ${actionHtml}
        </div>
      `;
      grid.appendChild(card);
    });
  }

  async viewAttemptFromHistoryByTestId(testId) {
    if (!this.historyData || this.historyData.length === 0) {
      await this.loadHistory();
    }
    const idx = (this.historyData || []).map((h, i) => ({ h, i }))
      .filter(x => x.h.testId === testId)
      .map(x => x.i)
      .pop();
    if (idx !== undefined && idx >= 0) {
      await this.reviewPastAttempt(idx);
    } else {
      await this.selectTest(testId);
    }
  }

  async loadHistory() {
    if (!this.currentUser) {
      let localAttempts = [];
      try { localAttempts = JSON.parse(localStorage.getItem('cgl_candidate_attempts') || '[]'); } catch(e){}
      this.historyData = localAttempts;
      const countEl = document.getElementById('navHistoryCount');
      if (countEl) countEl.innerText = this.historyData.length;
      const dropCountEl = document.getElementById('dropAttemptCount');
      if (dropCountEl) dropCountEl.innerText = this.historyData.length;
      const statTestsAttempted = document.getElementById('statTestsAttempted');
      if (statTestsAttempted) statTestsAttempted.innerText = this.historyData.length;
      if (this.historyData.length > 0) {
        const totalAccuracy = this.historyData.reduce((acc, h) => acc + (h.accuracy || 0), 0);
        const avgAcc = Math.round(totalAccuracy / this.historyData.length);
        const statAcc = document.getElementById('statAccuracy');
        if (statAcc) statAcc.innerText = `${avgAcc}%`;
        const totalScores = this.historyData.reduce((acc, h) => acc + (h.score || 0), 0);
        const totalMax = this.historyData.reduce((acc, h) => acc + (h.maxMarks || 75), 0);
        const avgScorePercent = Math.round((totalScores / (totalMax || 1)) * 100);
        const statAvg = document.getElementById('statAvgScore');
        if (statAvg) statAvg.innerText = `${avgScorePercent}%`;
      } else {
        const statAccuracy = document.getElementById('statAccuracy');
        if (statAccuracy) statAccuracy.innerText = '0%';
        const statAvgScore = document.getElementById('statAvgScore');
        if (statAvgScore) statAvgScore.innerText = '0%';
      }
      const banner = document.getElementById('recentAttemptBanner');
      if (banner) banner.style.display = 'none';
      const clearBtn = document.getElementById('btnClearHistory');
      if (clearBtn) clearBtn.style.display = this.historyData.length > 0 ? 'inline-block' : 'none';
      this.renderTestCards();
      return;
    }

    try {
      const res = await fetch('/api/history', { headers: this.getAuthHeaders() });
      const history = await res.json();
      this.historyData = history || [];

      // If user is not authenticated and server returned 0, fallback to guest local cache
      if (!this.currentUser && this.historyData.length === 0) {
        try {
          const localAttempts = JSON.parse(localStorage.getItem('cgl_candidate_attempts') || '[]');
          if (localAttempts.length > 0) {
            this.historyData = localAttempts;
          }
        } catch(e){}
      }

      const countEl = document.getElementById('navHistoryCount');
      if (countEl) countEl.innerText = this.historyData.length;
      const dropCountEl = document.getElementById('dropAttemptCount');
      if (dropCountEl) dropCountEl.innerText = this.historyData.length;
      const clearBtn = document.getElementById('btnClearHistory');
      if (clearBtn) clearBtn.style.display = this.historyData.length > 0 ? 'inline-block' : 'none';

      if (this.historyData.length > 0) {
        document.getElementById('statTestsAttempted').innerText = this.historyData.length;
        const totalAccuracy = this.historyData.reduce((acc, h) => acc + (h.accuracy || 0), 0);
        const avgAcc = Math.round(totalAccuracy / this.historyData.length);
        document.getElementById('statAccuracy').innerText = `${avgAcc}%`;

        const totalScores = this.historyData.reduce((acc, h) => acc + (h.score || 0), 0);
        const totalMax = this.historyData.reduce((acc, h) => acc + (h.maxMarks || 75), 0);
        const avgScorePercent = Math.round((totalScores / (totalMax || 1)) * 100);
        document.getElementById('statAvgScore').innerText = `${avgScorePercent}%`;

        // Render Recent Attempt Banner
        const latest = this.historyData[this.historyData.length - 1];
        const banner = document.getElementById('recentAttemptBanner');
        if (banner && latest) {
          const dateStr = latest.timestamp ? new Date(latest.timestamp).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Recent';
          banner.style.display = 'block';
          banner.innerHTML = `
            <div style="background: #e6f7ff; border: 1px solid #91d5ff; border-radius: 8px; padding: 14px 18px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
              <div>
                <span style="background: #1890ff; color: #fff; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 4px; text-transform: uppercase;">Latest Attempt</span>
                <strong style="margin-left: 8px; font-size: 15px; color: #003a8c;">${latest.testTitle}</strong>
                <span style="color: #595959; font-size: 13px; margin-left: 8px;">(${dateStr}) — Score: <strong>${latest.score}/${latest.maxMarks || 75}</strong> (${latest.accuracy}% Accuracy)</span>
              </div>
              <div style="display: flex; gap: 10px;">
                <button class="btn btn-primary" onclick="app.reviewPastAttempt(${this.historyData.length - 1})" style="padding: 6px 14px; font-size: 13px;">Review Solutions ↗</button>
                <button class="btn btn-outline" onclick="app.showHistoryView()" style="padding: 6px 14px; font-size: 13px;">View All (${this.historyData.length})</button>
              </div>
            </div>
          `;
        }
      } else {
        document.getElementById('statTestsAttempted').innerText = 0;
        document.getElementById('statAccuracy').innerText = '0%';
        document.getElementById('statAvgScore').innerText = '0%';
        const banner = document.getElementById('recentAttemptBanner');
        if (banner) banner.style.display = 'none';
      }
    } catch (err) {
      console.log('No history available.');
    } finally {
      this.renderTestCards();
    }
  }

  // --- Attempt History View Renderer ---
  async renderHistory() {
    const listContainer = document.getElementById('historyListContainer');
    if (!listContainer) return;

    if (!this.currentUser) {
      listContainer.innerHTML = `
        <div class="history-empty-card" style="border: 2px dashed #cbd5e1; padding: 48px 24px; text-align: center; background: #f8fafc; border-radius: 16px;">
          <div style="font-size: 48px; margin-bottom: 12px;">🔒</div>
          <h3 class="history-empty-title" style="font-size: 20px; font-weight: 700; color: #1e293b; margin-bottom: 8px;">Your Test History is Private</h3>
          <p class="history-empty-text" style="color: #64748b; max-width: 500px; margin: 0 auto 24px; line-height: 1.6;">
            Sign in to your candidate account or register for free to track all your mock test attempts, scores, solutions, and analytics securely.
          </p>
          <div style="display: flex; justify-content: center; gap: 12px; flex-wrap: wrap;">
            <button class="btn btn-primary" onclick="app.openAuthModal('login')">Sign In to Blackhole</button>
            <button class="btn btn-outline" onclick="app.openAuthModal('register')">Create Free Account</button>
          </div>
        </div>
      `;
      const clearBtn = document.getElementById('btnClearHistory');
      if (clearBtn) clearBtn.style.display = 'none';
      return;
    }

    listContainer.innerHTML = '<div style="padding: 30px; text-align: center; color: #64748b;">Loading your attempt history...</div>';

    try {
      const res = await fetch('/api/history', { headers: this.getAuthHeaders() });
      const history = await res.json();
      this.historyData = history || [];

      const clearBtn = document.getElementById('btnClearHistory');
      if (clearBtn) clearBtn.style.display = this.historyData.length > 0 ? 'inline-block' : 'none';

      if (!history || history.length === 0) {
        listContainer.innerHTML = `
          <div class="history-empty-card">
            <div class="history-empty-icon">📝</div>
            <h3 class="history-empty-title">No Tests Attempted Yet</h3>
            <p class="history-empty-text">You haven't submitted any mock tests under this account yet. Pick any 25-question mock test to begin practicing!</p>
            <button class="btn btn-primary" onclick="app.showDashboard()">Browse Available Tests</button>
          </div>
        `;
        return;
      }

      listContainer.innerHTML = '';
      const reversedHistory = [...history].reverse();
      reversedHistory.forEach((att, rIdx) => {
        const actualIndex = history.length - 1 - rIdx;
        const card = document.createElement('div');
        card.className = 'history-card';

        const dateStr = att.timestamp ? new Date(att.timestamp).toLocaleString('en-IN', {
          day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
        }) : 'Recent Attempt';

        const maxM = att.maxMarks || 75;
        const scorePct = Math.round((att.score / maxM) * 100);
        const mins = Math.floor((att.timeSpentSeconds || 0) / 60);
        const secs = (att.timeSpentSeconds || 0) % 60;
        const isNeedsWork = scorePct < 60;

        card.innerHTML = `
          <div class="history-card-header">
            <div class="history-title-group">
              <h3>${att.testTitle || 'SSC CGL Mains Mock Test'}</h3>
              <div class="history-date-stamp">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                Attempted on: ${dateStr}
              </div>
            </div>
            <div class="history-score-badge ${isNeedsWork ? 'needs-work' : ''}">
              <div class="history-score-main">${att.score} / ${maxM}</div>
              <div class="history-score-sub">${scorePct}% Marks (${att.accuracy || 0}% Accuracy)</div>
            </div>
          </div>

          <div class="history-metrics-grid">
            <div class="history-metric-item">
              <span class="val">${att.accuracy || 0}%</span>
              <span class="lbl">Accuracy</span>
            </div>
            <div class="history-metric-item">
              <span class="val">${att.attempted || 0} / 25</span>
              <span class="lbl">Attempted</span>
            </div>
            <div class="history-metric-item">
              <span class="val correct-val">✅ ${att.correct || 0}</span>
              <span class="lbl">Correct (+3)</span>
            </div>
            <div class="history-metric-item">
              <span class="val incorrect-val">❌ ${att.incorrect || 0}</span>
              <span class="lbl">Incorrect (-1)</span>
            </div>
            <div class="history-metric-item">
              <span class="val">⏱️ ${mins}m ${secs}s</span>
              <span class="lbl">Time Spent</span>
            </div>
          </div>

          <div class="history-card-actions" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div style="display:flex; gap:10px;">
              <button class="btn btn-outline" onclick="app.selectTest('${att.testId || 'cgl-mains-mock-01'}')">Re-attempt Test</button>
              <button class="btn btn-primary" onclick="app.reviewPastAttempt(${actualIndex})">Review Questions & Solutions ↗</button>
            </div>
            <button class="btn btn-outline" style="color:#ef4444; border-color:#fca5a5;" onclick="app.deleteAttempt('${att.attemptId}')" title="Permanently delete this attempt">
              🗑️ Delete Attempt
            </button>
          </div>
        `;
        listContainer.appendChild(card);
      });
    } catch (err) {
      listContainer.innerHTML = '<div style="color:red; padding: 20px;">Failed to load test history.</div>';
    }
  }

  async deleteAttempt(attemptId) {
    if (!attemptId) {
      alert('Attempt ID missing.');
      return;
    }
    if (!confirm('Are you sure you want to permanently delete this test attempt? This action cannot be undone.')) {
      return;
    }

    try {
      // 1. Immediately remove from browser localStorage cache
      try {
        let localAttempts = JSON.parse(localStorage.getItem('cgl_candidate_attempts') || '[]');
        localAttempts = localAttempts.filter(a => (a.attemptId || a.id) !== attemptId);
        localStorage.setItem('cgl_candidate_attempts', JSON.stringify(localAttempts));
      } catch(e){}

      // 2. Remove immediately from memory state
      this.historyData = this.historyData.filter(a => (a.attemptId || a.id) !== attemptId);

      // 3. Delete permanently from server (SQLite + Supabase + deleted_attempts tombstones)
      const res = await fetch(`/api/history/${encodeURIComponent(attemptId)}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      });
      const data = await res.json();
      if (res.ok) {
        alert('Test attempt permanently deleted.');
        await this.loadHistory();
        await this.renderHistory();
      } else {
        alert(data.error || 'Failed to delete test attempt.');
      }
    } catch (e) {
      console.error('Delete attempt error:', e);
      alert('Network error while deleting attempt.');
    }
  }

  async clearAllHistory() {
    if (!confirm('Are you sure you want to permanently delete ALL your test attempts? This will reset your score and accuracy statistics. This action cannot be undone.')) {
      return;
    }

    try {
      // 1. Clear permanently from browser storage
      try {
        localStorage.removeItem('cgl_candidate_attempts');
      } catch(e){}

      // 2. Clear from active memory
      this.historyData = [];

      // 3. Delete permanently across SQLite, Supabase and file storage
      const res = await fetch('/api/history/clear', {
        method: 'POST',
        headers: this.getAuthHeaders()
      });
      const data = await res.json();
      if (res.ok) {
        alert('All test attempts permanently cleared.');
        await this.loadHistory();
        await this.renderHistory();
      } else {
        alert(data.error || 'Failed to clear history.');
      }
    } catch (e) {
      console.error('Clear history error:', e);
      alert('Network error while clearing history.');
    }
  }

  async adminPurgeAllData() {
    if (!this.currentUser || this.currentUser.role !== 'admin') {
      alert('Only administrators can perform data purge operations.');
      return;
    }
    const confirmed = prompt('DANGER: This will permanently delete ALL student test attempt records from both local SQLite and the Supabase cloud database.\\n\\nType "PURGE" to confirm:');
    if (confirmed !== 'PURGE') {
      alert('Purge operation cancelled.');
      return;
    }

    try {
      const res = await fetch('/api/admin/clear-all-data', {
        method: 'POST',
        headers: this.getAuthHeaders()
      });
      const data = await res.json();
      if (res.ok) {
        alert(`Data purge completed successfully! ${data.records_deleted || 0} records were deleted.`);
        await this.loadHistory();
        await this.loadAdminData();
      } else {
        alert(data.error || 'Failed to purge data.');
      }
    } catch (e) {
      console.error('Admin purge error:', e);
      alert('Network error while purging data.');
    }
  }

  async reviewPastAttempt(actualIndex) {
    try {
      const res = await fetch('/api/history', { headers: this.getAuthHeaders() });
      const history = await res.json();
      const attempt = history[actualIndex];
      if (!attempt) {
        alert('Attempt not found.');
        return;
      }

      let questions = attempt.questions;
      if (!questions || questions.length === 0) {
        const testRes = await fetch(`/api/tests/${attempt.testId || 'cgl-mains-mock-01'}`);
        const testData = await testRes.json();
        questions = (testData.questions || []).map((q, idx) => ({
          index: idx,
          question_en: q.question_en,
          question_hi: q.question_hi,
          question_image: q.question_image,
          topic: q.topic,
          exam: q.exam,
          options: q.options,
          userSelected: null,
          correctOption: q.correct,
          status: 'unattempted',
          marks: 0,
          solution: q.solution,
          trick: q.trick,
          timeSpent: 0
        }));
      }

      const totalQ = questions.length;
      const mins = Math.floor((attempt.timeSpentSeconds || 0) / 60);
      const secs = (attempt.timeSpentSeconds || 0) % 60;

      this.currentTest = { id: attempt.testId, title: attempt.testTitle };
      this.showResults({
        testId: attempt.testId,
        title: attempt.testTitle || 'SSC CGL Mains Mock Test',
        score: attempt.score,
        maxMarks: attempt.maxMarks || 75,
        percentage: Math.round((attempt.score / (attempt.maxMarks || 75)) * 100),
        accuracy: attempt.accuracy || 0,
        attemptedCount: attempt.attempted || 0,
        totalQ: totalQ,
        correctCount: attempt.correct || 0,
        incorrectCount: attempt.incorrect || 0,
        timeFormatted: `${mins}m ${secs}s`,
        questions: questions
      });

      if (attempt.timestamp) {
        const dStr = new Date(attempt.timestamp).toLocaleString('en-IN', {
          day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
        });
        const sub = document.getElementById('resAttemptTimestamp');
        if (sub) sub.innerText = `Attempted on: ${dStr} • Candidate Performance & Complete Solutions`;
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error('Error reviewing attempt:', err);
      alert('Failed to load past attempt details.');
    }
  }

  // --- In-Progress Test Resume & Restart Engine ---
  async loadAllProgress() {
    this.activeProgressMap = {};
    if (!this.currentUser) {
      this.renderTestCards();
      return;
    }
    try {
      const res = await fetch('/api/progress', { headers: this.getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === 'object') {
          this.activeProgressMap = data;
        }
      }
    } catch (e) {
      console.warn('Failed to load progress from server:', e);
    }

    // Also check localStorage for client-side cached progress
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(`cgl_progress_${this.currentUser.id}_`)) {
          const tId = k.replace(`cgl_progress_${this.currentUser.id}_`, '');
          if (!this.activeProgressMap[tId]) {
            const raw = localStorage.getItem(k);
            if (raw) this.activeProgressMap[tId] = JSON.parse(raw);
          }
        }
      }
    } catch (e) {}

    this.renderTestCards();
  }

  getActiveTestProgress(testId) {
    if (!testId) return null;
    if (this.activeProgressMap && this.activeProgressMap[testId]) {
      return this.activeProgressMap[testId];
    }
    if (this.currentUser) {
      try {
        const local = localStorage.getItem(`cgl_progress_${this.currentUser.id}_${testId}`);
        if (local) return JSON.parse(local);
      } catch (e) {}
    }
    return null;
  }

  async saveActiveTestProgress() {
    if (!this.currentUser || !this.currentTest) return;
    const progressData = {
      testId: this.currentTest.id,
      testTitle: this.currentTest.title,
      currentQIndex: this.currentQIndex,
      userAnswers: this.userAnswers,
      timeRemaining: this.timeRemaining,
      totalDurationSeconds: this.totalDurationSeconds,
      timestamp: new Date().toISOString()
    };
    this.activeProgressMap[this.currentTest.id] = progressData;
    try {
      localStorage.setItem(`cgl_progress_${this.currentUser.id}_${this.currentTest.id}`, JSON.stringify(progressData));
    } catch (e) {}

    try {
      await fetch('/api/progress', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(progressData)
      });
    } catch (e) {
      console.warn('Progress save warning:', e);
    }
  }

  async clearActiveTestProgress(testId) {
    if (!testId) return;
    if (this.activeProgressMap) {
      delete this.activeProgressMap[testId];
    }
    if (this.currentUser) {
      try {
        localStorage.removeItem(`cgl_progress_${this.currentUser.id}_${testId}`);
      } catch (e) {}
      try {
        await fetch(`/api/progress/${testId}`, {
          method: 'DELETE',
          headers: this.getAuthHeaders()
        });
      } catch (e) {}
    }
    this.renderTestCards();
  }

  openResumeModal(testId) {
    const prog = this.getActiveTestProgress(testId);
    if (!prog) {
      this.selectTestDirect(testId);
      return;
    }
    this.pendingResumeTestId = testId;
    const t = this.tests.find(x => x.id === testId) || { title: prog.testTitle || 'SSC CGL Mock Test', numQuestions: 25 };

    let answered = 0;
    if (prog.userAnswers) {
      Object.values(prog.userAnswers).forEach(ans => {
        if (ans && ans.selected) answered++;
      });
    }
    const totalQ = (prog.userAnswers ? Object.keys(prog.userAnswers).length : t.numQuestions) || 25;
    const remaining = prog.timeRemaining !== undefined ? prog.timeRemaining : (25 * 60);
    const remMins = Math.floor(remaining / 60);
    const remSecs = remaining % 60;
    const timeStr = `${remMins.toString().padStart(2, '0')}:${remSecs.toString().padStart(2, '0')}`;

    const titleEl = document.getElementById('resumeTestTitle');
    if (titleEl) titleEl.innerText = t.title;
    const subEl = document.getElementById('resumeTestSubtitle');
    if (subEl) subEl.innerText = `Paused at ${timeStr} remaining`;
    const ansEl = document.getElementById('resumeAnsweredStat');
    if (ansEl) ansEl.innerText = `${answered} / ${totalQ}`;
    const timeEl = document.getElementById('resumeTimeStat');
    if (timeEl) timeEl.innerText = `${remMins}m ${remSecs}s`;

    const modal = document.getElementById('resumeModal');
    if (modal) modal.style.display = 'flex';
  }

  closeResumeModal() {
    const modal = document.getElementById('resumeModal');
    if (modal) modal.style.display = 'none';
    this.pendingResumeTestId = null;
  }

  async confirmResumeTest() {
    const testId = this.pendingResumeTestId;
    this.closeResumeModal();
    if (testId) {
      await this.resumeTest(testId);
    }
  }

  async confirmRestartTest() {
    const testId = this.pendingResumeTestId;
    this.closeResumeModal();
    if (testId) {
      await this.restartTest(testId);
    }
  }

  async resumeTest(testId) {
    if (!this.currentUser) {
      this.pendingTestId = testId;
      this.openAuthModal('login', 'Please sign in to resume your test.');
      return;
    }

    try {
      if (!this.currentTest || this.currentTest.id !== testId) {
        const res = await fetch(`/api/tests/${testId}`, { headers: this.getAuthHeaders() });
        if (res.status === 401) {
          this.pendingTestId = testId;
          this.openAuthModal('login', 'Sign in required to resume test.');
          return;
        }
        this.currentTest = await res.json();
      }

      const prog = this.getActiveTestProgress(testId);
      if (!prog) {
        this.startTest();
        return;
      }

      // Restore user answers
      this.userAnswers = prog.userAnswers || {};
      for (let i = 0; i < this.currentTest.questions.length; i++) {
        if (!this.userAnswers[i]) {
          this.userAnswers[i] = {
            selected: null,
            status: i === 0 ? 'not-answered' : 'not-visited',
            marked: false,
            timeSpent: 0
          };
        }
      }

      this.currentQIndex = prog.currentQIndex || 0;
      this.totalDurationSeconds = prog.totalDurationSeconds || ((this.currentTest.durationMinutes || 25) * 60);
      this.timeRemaining = prog.timeRemaining !== undefined ? prog.timeRemaining : this.totalDurationSeconds;

      this.hideAllViews();
      document.body.classList.add('in-exam');
      document.getElementById('testInterfaceView').style.display = 'flex';

      const hInfo = document.getElementById('headerTestInfo');
      if (hInfo) hInfo.style.display = 'flex';
      const hTitle = document.getElementById('headerTestTitle');
      if (hTitle) hTitle.innerText = this.currentTest.title;
      const hTimer = document.getElementById('headerTimerSection');
      if (hTimer) hTimer.style.display = 'flex';
      const cBtn = document.getElementById('calcBtn');
      if (cBtn) cBtn.style.display = 'flex';
      const lWrap = document.getElementById('langSelectorWrap');
      if (lWrap) lWrap.style.display = 'flex';
      const sQ = document.getElementById('secQCount');
      if (sQ) sQ.innerText = `${this.currentTest.questions.length} Qs`;

      const navLinks = document.getElementById('tbNavLinks');
      if (navLinks) navLinks.style.display = 'none';

      const examTools = ['btnQuestionPaper', 'btnExamInstructions', 'fontControlWrap', 'btnPauseTest', 'btnFullscreen'];
      examTools.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'inline-flex';
      });

      this.startTimer();
      this.renderPalette();
      this.loadQuestion(this.currentQIndex);
    } catch (err) {
      console.error('Error resuming test:', err);
      alert('Failed to resume test details.');
    }
  }

  promptRestartTest(testId) {
    if (confirm('Are you sure you want to restart this test from the beginning? All your current answers and timer progress will be cleared.')) {
      this.restartTest(testId);
    }
  }

  async restartTest(testId) {
    await this.clearActiveTestProgress(testId);
    await this.selectTestDirect(testId);
  }

  promptRestartCurrentTest() {
    if (!this.currentTest) return;
    if (confirm('Restart this test from the beginning? Your answers will be reset and timer will start back at 25:00.')) {
      this.stopTimer();
      const testId = this.currentTest.id;
      this.clearActiveTestProgress(testId).then(() => {
        this.startTest();
      });
    }
  }

  async selectTestDirect(testId) {
    try {
      const res = await fetch(`/api/tests/${testId}`, { headers: this.getAuthHeaders() });
      if (res.status === 401) {
        this.pendingTestId = testId;
        this.openAuthModal('login', 'Sign in required to access test content. Please log in.');
        return;
      }
      this.currentTest = await res.json();
      this.showInstructions();
    } catch (err) {
      alert('Failed to load test details.');
    }
  }

  // --- Active Test Execution & Timer ---
  async selectTest(testId) {
    if (!this.currentUser) {
      this.pendingTestId = testId;
      this.openAuthModal('login', 'Please sign in or create a free candidate account before starting this mock test.');
      return;
    }

    const prog = this.getActiveTestProgress(testId);
    if (prog) {
      this.openResumeModal(testId);
      return;
    }

    await this.selectTestDirect(testId);
  }

  showInstructions() {
    if (!this.currentUser) {
      this.openAuthModal('login', 'Please sign in before starting any test.');
      return;
    }
    if (!this.currentTest) return;
    this.hideAllViews();
    document.getElementById('instructionsView').style.display = 'flex';
    document.getElementById('instTestTitle').innerText = this.currentTest.title;
    document.getElementById('instTestSubtitle').innerText = this.currentTest.subtitle || '';
    document.getElementById('instTotalQuestions').innerText = this.currentTest.questions.length;
    document.getElementById('instDuration').innerText = `${this.currentTest.durationMinutes} Mins`;
    document.getElementById('instMaxMarks').innerText = `${this.currentTest.questions.length * (this.currentTest.marksPerQuestion || 3)} Marks`;
  }

  startTest() {
    if (!this.currentUser) {
      this.openAuthModal('login', 'Please sign in before starting any test.');
      return;
    }
    if (!document.getElementById('instAgreeCheck').checked) {
      alert('Please check the agreement box before proceeding.');
      return;
    }

    this.currentQIndex = 0;
    this.userAnswers = {};
    for (let i = 0; i < this.currentTest.questions.length; i++) {
      this.userAnswers[i] = {
        selected: null,
        status: i === 0 ? 'not-answered' : 'not-visited',
        marked: false,
        timeSpent: 0
      };
    }

    this.hideAllViews();
    document.body.classList.add('in-exam');
    document.getElementById('testInterfaceView').style.display = 'flex';

    const hInfo = document.getElementById('headerTestInfo');
    if (hInfo) hInfo.style.display = 'flex';
    const hTitle = document.getElementById('headerTestTitle');
    if (hTitle) hTitle.innerText = this.currentTest.title;
    const hTimer = document.getElementById('headerTimerSection');
    if (hTimer) hTimer.style.display = 'flex';
    const cBtn = document.getElementById('calcBtn');
    if (cBtn) cBtn.style.display = 'flex';
    const lWrap = document.getElementById('langSelectorWrap');
    if (lWrap) lWrap.style.display = 'flex';
    const sQ = document.getElementById('secQCount');
    if (sQ) sQ.innerText = `${this.currentTest.questions.length} Qs`;

    const navLinks = document.getElementById('tbNavLinks');
    if (navLinks) navLinks.style.display = 'none';

    const examTools = ['btnQuestionPaper', 'btnExamInstructions', 'fontControlWrap', 'btnPauseTest', 'btnFullscreen'];
    examTools.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = 'inline-flex';
    });

    this.totalDurationSeconds = (this.currentTest.durationMinutes || 25) * 60;
    this.timeRemaining = this.totalDurationSeconds;
    this.startTimer();

    this.renderPalette();
    this.loadQuestion(0);
    this.saveActiveTestProgress();
  }

  startTimer() {
    this.stopTimer();
    this.updateTimerDisplay();
    this.timerInterval = setInterval(() => {
      if (this.timeRemaining > 0) {
        this.timeRemaining--;
        if (this.userAnswers[this.currentQIndex]) {
          this.userAnswers[this.currentQIndex].timeSpent++;
        }
        if (this.timeRemaining % 5 === 0) {
          this.saveActiveTestProgress();
        }
        this.updateTimerDisplay();
      } else {
        this.stopTimer();
        alert('Time is up! Your test is being automatically submitted.');
        this.finalSubmitTest();
      }
    }, 1000);
  }

  stopTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  updateTimerDisplay() {
    const mins = Math.floor(this.timeRemaining / 60);
    const secs = this.timeRemaining % 60;
    const str = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    const display = document.getElementById('timerDisplay');
    if (display) {
      display.innerText = str;
      if (this.timeRemaining < 300) {
        display.classList.add('warning');
      } else {
        display.classList.remove('warning');
      }
    }
  }

  setLanguage(lang) {
    this.language = lang;
    this.loadQuestion(this.currentQIndex);
  }

  loadQuestion(index) {
    this.currentQIndex = index;
    const q = this.currentTest.questions[index];
    if (!q) return;

    const sidebar = document.querySelector('.palette-sidebar');
    if (sidebar && sidebar.classList.contains('mobile-open')) {
      sidebar.classList.remove('mobile-open');
    }

    if (this.userAnswers[index].status === 'not-visited') {
      this.userAnswers[index].status = 'not-answered';
    }

    document.getElementById('currentQNumberBadge').innerText = `Question ${index + 1}`;
    document.getElementById('currentQTopicTag').innerText = q.topic || 'Quantitative Aptitude';
    document.getElementById('currentQExamTag').innerText = q.exam || 'SSC CGL Mains 2026';

    const isMarked = this.userAnswers[index].marked;
    document.getElementById('markReviewTopText').innerText = isMarked ? '★ Marked for Review' : '☆ Mark for Review';

    const enEl = document.getElementById('qTextEn');
    const hiEl = document.getElementById('qTextHi');

    if (q.question_image) {
      enEl.style.display = 'block';
      hiEl.style.display = 'none';
      enEl.innerHTML = `<img src="${q.question_image}" class="q-image-block" alt="Question ${index + 1}">`;
    } else if (this.language === 'en') {
      enEl.style.display = 'block';
      hiEl.style.display = 'none';
      enEl.innerText = q.question_en || q.question_hi;
    } else if (this.language === 'hi') {
      enEl.style.display = 'none';
      hiEl.style.display = 'block';
      hiEl.innerText = q.question_hi || q.question_en;
    } else {
      enEl.style.display = 'block';
      hiEl.style.display = 'block';
      enEl.innerText = q.question_en || '';
      hiEl.innerText = q.question_hi || '';
    }

    const optContainer = document.getElementById('optionsContainer');
    optContainer.innerHTML = '';
    const selected = this.userAnswers[index].selected;

    q.options.forEach(opt => {
      const isSelected = selected === opt.id;
      const row = document.createElement('div');
      row.className = `option-row ${isSelected ? 'selected' : ''}`;
      row.onclick = () => this.selectOption(opt.id);

      const optContent = opt.image
        ? `<img src="${opt.image}" class="opt-image-block" alt="Option ${opt.id}">`
        : (opt.text || '');

      row.innerHTML = `
        <input type="radio" name="testOption" class="opt-radio" ${isSelected ? 'checked' : ''}>
        <span class="opt-letter">(${opt.id})</span>
        <span class="opt-text">${optContent}</span>
      `;
      optContainer.appendChild(row);
    });

    document.getElementById('prevBtn').disabled = (index === 0);
    this.renderPalette();
    this.updateBookmarkButton();
  }

  selectOption(optId) {
    const qState = this.userAnswers[this.currentQIndex];
    qState.selected = optId;
    this.saveActiveTestProgress();
    this.loadQuestion(this.currentQIndex);
  }

  clearResponse() {
    const qState = this.userAnswers[this.currentQIndex];
    qState.selected = null;
    qState.status = qState.marked ? 'marked' : 'not-answered';
    this.saveActiveTestProgress();
    this.loadQuestion(this.currentQIndex);
  }

  saveAndNext() {
    const qState = this.userAnswers[this.currentQIndex];
    if (qState.selected) {
      qState.status = qState.marked ? 'marked-answered' : 'answered';
    } else {
      qState.status = qState.marked ? 'marked' : 'not-answered';
    }
    this.saveActiveTestProgress();
    if (this.currentQIndex < this.currentTest.questions.length - 1) {
      this.loadQuestion(this.currentQIndex + 1);
    } else {
      this.renderPalette();
    }
  }

  markReviewAndNext() {
    const qState = this.userAnswers[this.currentQIndex];
    qState.marked = true;
    if (qState.selected) {
      qState.status = 'marked-answered';
    } else {
      qState.status = 'marked';
    }
    this.saveActiveTestProgress();
    if (this.currentQIndex < this.currentTest.questions.length - 1) {
      this.loadQuestion(this.currentQIndex + 1);
    } else {
      this.renderPalette();
    }
  }

  toggleMarkReview() {
    const qState = this.userAnswers[this.currentQIndex];
    qState.marked = !qState.marked;
    if (qState.marked) {
      qState.status = qState.selected ? 'marked-answered' : 'marked';
    } else {
      qState.status = qState.selected ? 'answered' : 'not-answered';
    }
    this.saveActiveTestProgress();
    this.loadQuestion(this.currentQIndex);
  }

  goToPrevQuestion() {
    if (this.currentQIndex > 0) {
      this.loadQuestion(this.currentQIndex - 1);
    }
  }

  renderPalette() {
    const grid = document.getElementById('paletteGrid');
    if (!grid) return;
    grid.innerHTML = '';

    let answered = 0, notAnswered = 0, notVisited = 0, marked = 0, markedAnswered = 0;

    for (let i = 0; i < this.currentTest.questions.length; i++) {
      const state = this.userAnswers[i];
      let statusClass = 'not-visited';

      if (state.status === 'answered') { statusClass = 'answered'; answered++; }
      else if (state.status === 'not-answered') { statusClass = 'not-answered'; notAnswered++; }
      else if (state.status === 'marked') { statusClass = 'marked'; marked++; }
      else if (state.status === 'marked-answered') { statusClass = 'marked-answered'; markedAnswered++; }
      else { notVisited++; }

      const btn = document.createElement('button');
      btn.className = `palette-btn ${statusClass} ${i === this.currentQIndex ? 'active' : ''}`;
      btn.innerText = i + 1;
      btn.onclick = () => this.loadQuestion(i);
      grid.appendChild(btn);
    }

    document.getElementById('countAnswered').innerText = answered;
    document.getElementById('countNotAnswered').innerText = notAnswered;
    document.getElementById('countNotVisited').innerText = notVisited;
    document.getElementById('countMarked').innerText = marked;
    document.getElementById('countMarkedAnswered').innerText = markedAnswered;

    const mobileCount = document.getElementById('paletteAnsweredMobileCount');
    if (mobileCount) mobileCount.innerText = answered + markedAnswered;
  }

  promptSubmitTest() {
    let answered = 0, notAnswered = 0, marked = 0, notVisited = 0;
    for (let i = 0; i < this.currentTest.questions.length; i++) {
      const s = this.userAnswers[i];
      if (s.status === 'answered' || s.status === 'marked-answered') answered++;
      else if (s.status === 'not-answered') notAnswered++;
      else if (s.status === 'marked') marked++;
      else notVisited++;
    }

    document.getElementById('modalTotalQ').innerText = this.currentTest.questions.length;
    document.getElementById('modalAnsQ').innerText = answered;
    document.getElementById('modalNotAnsQ').innerText = notAnswered;
    document.getElementById('modalMarkedQ').innerText = marked;
    document.getElementById('modalNotVisQ').innerText = notVisited;

    document.getElementById('submitModal').style.display = 'flex';
  }

  closeSubmitModal() {
    document.getElementById('submitModal').style.display = 'none';
  }

  finalSubmitTest() {
    this.closeSubmitModal();
    this.stopTimer();
    if (this.currentTest && this.currentTest.id) {
      this.clearActiveTestProgress(this.currentTest.id);
    }

    let score = 0, correctCount = 0, incorrectCount = 0, attemptedCount = 0, unattemptedCount = 0;
    const marksPerQ = this.currentTest.marksPerQuestion || 3;
    const negMarks = this.currentTest.negativeMarks || 1;
    const totalQ = this.currentTest.questions.length;
    const maxMarks = totalQ * marksPerQ;

    const evaluatedQuestions = [];

    this.currentTest.questions.forEach((q, idx) => {
      const userState = this.userAnswers[idx] || {};
      const userSelected = userState.selected;
      const isCorrect = userSelected && userSelected.toUpperCase() === q.correct.toUpperCase();
      const isAttempted = !!userSelected;

      let marksEarned = 0;
      let status = 'unattempted';

      if (isAttempted) {
        attemptedCount++;
        if (isCorrect) {
          correctCount++;
          marksEarned = marksPerQ;
          status = 'correct';
        } else {
          incorrectCount++;
          marksEarned = -negMarks;
          status = 'incorrect';
        }
      } else {
        unattemptedCount++;
      }

      score += marksEarned;

      evaluatedQuestions.push({
        index: idx,
        question_en: q.question_en,
        question_hi: q.question_hi,
        question_image: q.question_image,
        topic: q.topic,
        exam: q.exam,
        options: q.options,
        userSelected: userSelected,
        correctOption: q.correct,
        status: status,
        marks: marksEarned,
        solution: q.solution,
        trick: q.trick,
        timeSpent: userState.timeSpent || 0
      });
    });

    const accuracy = attemptedCount > 0 ? Math.round((correctCount / attemptedCount) * 100) : 0;
    const percentage = Math.round((score / maxMarks) * 100);
    const timeSpentTotal = this.totalDurationSeconds - this.timeRemaining;
    const timeMins = Math.floor(timeSpentTotal / 60);
    const timeSecs = timeSpentTotal % 60;

    const submissionPayload = {
      testId: this.currentTest.id,
      testTitle: this.currentTest.title,
      timestamp: new Date().toISOString(),
      score,
      maxMarks,
      accuracy,
      attempted: attemptedCount,
      correct: correctCount,
      incorrect: incorrectCount,
      unattempted: unattemptedCount,
      timeSpentSeconds: timeSpentTotal,
      userEmail: (this.currentUser && this.currentUser.email) ? this.currentUser.email : (localStorage.getItem('cgl_candidate_email') || ''),
      userName: (this.currentUser && this.currentUser.full_name) ? this.currentUser.full_name : (localStorage.getItem('cgl_candidate_name') || ''),
      questions: evaluatedQuestions
    };

    try {
      const localAttempts = JSON.parse(localStorage.getItem('cgl_candidate_attempts') || '[]');
      localAttempts.push(submissionPayload);
      localStorage.setItem('cgl_candidate_attempts', JSON.stringify(localAttempts));
    } catch(e) {}

    // Send to backend with Auth header
    fetch('/api/submit', {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify(submissionPayload)
    })
      .then(async r => {
        const stats = await r.json();
        await this.loadHistory();
        this.renderTestCards();
        if (stats && stats.realRank) {
          this.updateResultWithRealStats(stats);
        }
      })
      .catch(err => console.error('Save result error:', err));

    this.showResults({
      testId: this.currentTest.id,
      title: this.currentTest.title,
      score,
      maxMarks,
      percentage,
      accuracy,
      attemptedCount,
      totalQ,
      correctCount,
      incorrectCount,
      timeFormatted: `${timeMins}m ${timeSecs}s`,
      questions: evaluatedQuestions
    });
  }

  updateResultWithRealStats(stats) {
    if (!stats) return;

    const compRank = document.getElementById('compRankYou');
    const compScoreTop = document.getElementById('compScoreTop');
    const compScoreAvg = document.getElementById('compScoreAvg');

    const compAccTop = document.getElementById('compAccTop');
    const compAccAvg = document.getElementById('compAccAvg');

    const compAttTop = document.getElementById('compAttTop');
    const compAttAvg = document.getElementById('compAttAvg');

    const compTimeTop = document.getElementById('compTimeTop');
    const compTimeAvg = document.getElementById('compTimeAvg');

    const compRankTop = document.getElementById('compRankTop');
    const compRankAvg = document.getElementById('compRankAvg');

    if (compRank && stats.realRank) {
      const total = stats.totalCandidates || 1;
      compRank.innerText = `AIR #${stats.realRank} / ${total}`;
    }

    if (stats.topper) {
      if (compScoreTop) compScoreTop.innerText = `${stats.topper.score} / ${stats.topper.maxMarks || 75}`;
      if (compAccTop) compAccTop.innerText = `${stats.topper.accuracy}%`;
      if (compAttTop) compAttTop.innerText = `${stats.topper.attempted} / 25`;
      if (compTimeTop) compTimeTop.innerText = stats.topper.timeFormatted;
      if (compRankTop) compRankTop.innerText = 'AIR #1';
    }

    if (stats.average) {
      if (compScoreAvg) compScoreAvg.innerText = `${stats.average.score} / 75`;
      if (compAccAvg) compAccAvg.innerText = `${stats.average.accuracy}%`;
      if (compAttAvg) compAttAvg.innerText = `${stats.average.attempted} / 25`;
      if (compTimeAvg) compTimeAvg.innerText = stats.average.timeFormatted;
      if (compRankAvg) {
        const avgRank = Math.max(1, Math.ceil((stats.totalCandidates || 1) / 2));
        compRankAvg.innerText = `AIR #${avgRank}`;
      }
    }
  }

  showResults(res) {
    this.hideAllViews();
    document.getElementById('resultView').style.display = 'block';

    document.getElementById('resTestTitle').innerText = res.title;
    document.getElementById('resScoreVal').innerText = res.score;
    document.getElementById('resMaxMarks').innerText = res.maxMarks;
    document.getElementById('resPercentage').innerText = `${res.percentage}% Score`;

    document.getElementById('resAccuracy').innerText = `${res.accuracy}%`;
    document.getElementById('resAttempted').innerText = `${res.attemptedCount} / ${res.totalQ}`;
    document.getElementById('resCorrect').innerText = res.correctCount;
    document.getElementById('resIncorrect').innerText = res.incorrectCount;
    document.getElementById('resTimeTaken').innerText = res.timeFormatted;

    document.getElementById('filterAllCount').innerText = res.totalQ;
    document.getElementById('filterCorrectCount').innerText = res.correctCount;
    document.getElementById('filterIncorrectCount').innerText = res.incorrectCount;
    document.getElementById('filterUnattemptedCount').innerText = res.totalQ - res.attemptedCount;

    // Testbook You vs Toppers Comparison Metrics
    const candidateName = (this.currentUser && this.currentUser.full_name) ? this.currentUser.full_name : 'Candidate';
    const compHeader = document.getElementById('compHeaderYou');
    if (compHeader) compHeader.innerText = `You (${candidateName})`;

    const stampEl = document.getElementById('resAttemptTimestamp');
    if (stampEl && !res.customStamp) {
      stampEl.innerText = `Candidate: ${candidateName} • Comprehensive score report and solutions`;
    }

    const compScore = document.getElementById('compScoreYou');
    if (compScore) compScore.innerText = `${res.score} / ${res.maxMarks}`;
    const compAcc = document.getElementById('compAccYou');
    if (compAcc) compAcc.innerText = `${res.accuracy}%`;
    const compAtt = document.getElementById('compAttYou');
    if (compAtt) compAtt.innerText = `${res.attemptedCount} / ${res.totalQ}`;
    const compTime = document.getElementById('compTimeYou');
    if (compTime) compTime.innerText = res.timeFormatted;

    // Fetch real live statistics & ranking from database
    const tId = res.testId || (this.currentTest && this.currentTest.id) || 'cgl-mains-mock-01';
    fetch(`/api/test-stats?testId=${encodeURIComponent(tId)}&score=${res.score}`, {
      headers: this.getAuthHeaders()
    })
      .then(r => r.json())
      .then(stats => this.updateResultWithRealStats(stats))
      .catch(err => console.error('Error fetching real test stats:', err));

    // Topic-wise Performance Breakdown
    const breakdownContainer = document.getElementById('topicBreakdownList');
    if (breakdownContainer && res.questions) {
      const topicStats = {};
      res.questions.forEach(q => {
        const top = q.topic || 'Quantitative Aptitude';
        if (!topicStats[top]) {
          topicStats[top] = { total: 0, correct: 0, incorrect: 0, unattempted: 0 };
        }
        topicStats[top].total++;
        if (q.status === 'correct') topicStats[top].correct++;
        else if (q.status === 'incorrect') topicStats[top].incorrect++;
        else topicStats[top].unattempted++;
      });

      breakdownContainer.innerHTML = Object.entries(topicStats).map(([topic, stat]) => {
        const acc = stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0;
        let badgeClass = 'strong';
        let badgeLabel = 'Strong';
        let barColor = '#10b981';

        if (acc < 45) {
          badgeClass = 'weak';
          badgeLabel = 'Needs Focus';
          barColor = '#ef4444';
        } else if (acc < 75) {
          badgeClass = 'moderate';
          badgeLabel = 'Moderate';
          barColor = '#f59e0b';
        }

        return `
          <div class="topic-row">
            <div class="topic-meta-row">
              <span class="topic-name">${topic} (${stat.correct}/${stat.total} Correct)</span>
              <span class="topic-tag ${badgeClass}">${badgeLabel} (${acc}%)</span>
            </div>
            <div class="topic-bar-bg">
              <div class="topic-bar-fill" style="width: ${acc}%; background: ${barColor};"></div>
            </div>
          </div>
        `;
      }).join('');
    }

    this.evaluatedQuestions = res.questions;
    this.filterSolutions('all');
  }

  filterSolutions(filter) {
    this.solFilter = filter;
    document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
    if (filter === 'all') document.querySelector('.filter-chip:nth-child(1)').classList.add('active');
    else if (filter === 'correct') document.querySelector('.chip-correct').classList.add('active');
    else if (filter === 'incorrect') document.querySelector('.chip-incorrect').classList.add('active');
    else if (filter === 'unattempted') document.querySelector('.chip-unattempted').classList.add('active');

    const container = document.getElementById('solutionsListArea');
    container.innerHTML = '';

    const filtered = (this.evaluatedQuestions || []).filter(q => filter === 'all' || q.status === filter);

    if (filtered.length === 0) {
      container.innerHTML = `<div style="padding: 30px; text-align: center; color: #64748b;">No questions match the filter "${filter}".</div>`;
      return;
    }

    filtered.forEach(q => {
      const card = document.createElement('div');
      card.className = `sol-card ${q.status}-card`;

      const correctOptObj = q.options.find(o => o.id === q.correctOption) || {};
      const userOptObj = q.options.find(o => o.id === q.userSelected) || null;
      const qBodyHtml = q.question_image
        ? `<img src="${q.question_image}" class="q-image-block" alt="Question ${q.index + 1}">`
        : `<div class="english-text">${q.question_en || ''}</div><div class="hindi-text">${q.question_hi || ''}</div>`;
      const userAnsHtml = userOptObj
        ? `(${userOptObj.id}) ${userOptObj.image ? `<img src="${userOptObj.image}" class="opt-image-inline" alt="Option ${userOptObj.id}">` : (userOptObj.text || '')}`
        : '<span class="text-muted">Not Attempted</span>';
      const correctAnsHtml = `(${correctOptObj.id}) ${correctOptObj.image ? `<img src="${correctOptObj.image}" class="opt-image-inline" alt="Option ${correctOptObj.id}">` : (correctOptObj.text || '')}`;

      card.innerHTML = `
        <div class="sol-meta">
          <span class="sol-q-title">Q${q.index + 1}. [${q.topic || 'Maths'}] • ${q.exam || 'SSC CGL'}</span>
          <span class="status-tag ${q.status}">${q.status.toUpperCase()} (${q.marks >= 0 ? '+' + q.marks : q.marks})</span>
        </div>
        <div class="sol-q-body">
          ${qBodyHtml}
        </div>
        <div class="sol-answers-grid">
          <div><strong>Your Answer:</strong> ${userAnsHtml}</div>
          <div><strong>Correct Answer:</strong> <span class="text-success">${correctAnsHtml}</span></div>
          <div><strong>Time Spent:</strong> ${q.timeSpent}s</div>
        </div>
        <div class="sol-explanation-box">
          <div class="sol-exp-title">Detailed Solution / विस्तृत व्याख्या:</div>
          <div class="sol-exp-text">${q.solution || 'Solution not available.'}</div>
          ${q.trick ? `<div class="trick-box" style="background:#eff6ff; border-left:4px solid #2563eb; padding:10px 14px; border-radius:6px; margin-top:10px; font-size:13px; color:#1e3a8a;"><strong>💡 Smart Trick / Speed Method:</strong> ${q.trick}</div>` : ''}
        </div>
      `;
      container.appendChild(card);
    });
  }

  reattemptCurrentTest() {
    if (this.currentTest && this.currentTest.id) {
      this.selectTest(this.currentTest.id);
    } else {
      this.showDashboard();
    }
  }

  // --- Study Materials & Personal Notes Management ---
  async loadStudyMaterials() {
    try {
      const res = await fetch('/api/study-materials');
      const data = await res.json();
      data.forEach(item => {
        if (item.id === 'mat_ga_plan') {
          const el = document.getElementById('gaPlanMarkdownContainer');
          if (el) el.innerHTML = this.renderMarkdown(item.content);
        } else if (item.id === 'mat_formula_vault') {
          const el = document.getElementById('formulaVaultMarkdownContainer');
          if (el) el.innerHTML = this.renderMarkdown(item.content);
        }
      });
      this.materialsLoaded = true;
    } catch (e) {
      console.error('Error loading study materials:', e);
    }
    await this.loadStudentNotes();
  }

  switchStudyTab(tab) {
    this.currentStudyTab = tab;
    document.querySelectorAll('.study-sub-tab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.study-tab-content').forEach(c => c.style.display = 'none');

    if (tab === 'notes') {
      const btn = document.getElementById('tabBtnNotes');
      const content = document.getElementById('studyContentNotes');
      if (btn) btn.classList.add('active');
      if (content) content.style.display = 'block';
      this.loadStudentNotes();
    } else if (tab === 'founder') {
      this.currentStudyTab = 'founder';
      const btn = document.getElementById('tabBtnFounder');
      const content = document.getElementById('studyContentFounder');
      if (btn) btn.classList.add('active');
      if (content) content.style.display = 'block';
    } else {
      // Default to GA Plan
      this.currentStudyTab = 'ga';
      const btn = document.getElementById('tabBtnGA');
      const content = document.getElementById('studyContentGA');
      if (btn) btn.classList.add('active');
      if (content) content.style.display = 'block';
    }
  }

  async loadStudentNotes() {
    const grid = document.getElementById('studentNotesGrid');
    if (!grid) return;

    if (!this.currentUser) {
      grid.innerHTML = `
        <div style="grid-column: 1/-1; padding: 40px; text-align: center; background:#fff; border-radius:10px; border:1px solid #e2e8f0;">
          <h3>Personal Notes Vault</h3>
          <p style="color:#64748b; margin:10px 0 16px;">Please sign in to create and save personal study notes and formula shortcuts permanently.</p>
          <button class="btn btn-primary" onclick="app.openAuthModal('login')">Sign In to View Notes</button>
        </div>
      `;
      return;
    }

    try {
      const res = await fetch('/api/notes', { headers: this.getAuthHeaders() });
      const notes = await res.json();
      this.userNotes = notes || [];

      const countEl = document.getElementById('userNotesCount');
      if (countEl) countEl.innerText = this.userNotes.length;

      if (this.userNotes.length === 0) {
        grid.innerHTML = `
          <div style="grid-column: 1/-1; padding: 40px; text-align: center; background:#fff; border-radius:10px; border:2px dashed #cbd5e1;">
            <h3>No Personal Notes Yet</h3>
            <p style="color:#64748b; margin:8px 0 16px;">Create your first personal study note for formulas, mistakes to avoid, or exam strategies.</p>
            <button class="btn btn-primary" onclick="app.openNoteModal()">+ Create Personal Note</button>
          </div>
        `;
        return;
      }

      grid.innerHTML = '';
      this.userNotes.forEach(n => {
        const card = document.createElement('div');
        card.className = 'note-card';
        const dateStr = n.updated_at ? new Date(n.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
        card.innerHTML = `
          <div class="note-card-top">
            <span class="note-topic-tag">${n.topic || 'General'}</span>
            <h4 class="note-title">${n.title}</h4>
            <div class="note-snippet">${n.content}</div>
          </div>
          <div class="note-card-bottom">
            <span class="note-date">Updated: ${dateStr}</span>
            <div class="note-actions">
              <button class="btn-icon-sm" onclick="app.openNoteModal('${n.id}')">Edit</button>
              <button class="btn-icon-sm text-danger" onclick="app.deleteNote('${n.id}')">Delete</button>
            </div>
          </div>
        `;
        grid.appendChild(card);
      });
    } catch (e) {
      grid.innerHTML = '<div style="color:red; padding:20px;">Failed to load personal notes.</div>';
    }
  }

  openNoteModal(noteId = null) {
    if (!this.currentUser) {
      this.openAuthModal('login');
      return;
    }
    const modal = document.getElementById('noteModal');
    const titleInput = document.getElementById('noteTitleInput');
    const topicInput = document.getElementById('noteTopicInput');
    const contentInput = document.getElementById('noteContentInput');
    const idInput = document.getElementById('editNoteId');
    const modalTitle = document.getElementById('noteModalTitle');

    if (noteId) {
      const note = this.userNotes.find(n => n.id === noteId);
      if (note) {
        idInput.value = note.id;
        titleInput.value = note.title;
        topicInput.value = note.topic || 'Algebra';
        contentInput.value = note.content;
        modalTitle.innerText = 'Edit Study Note';
      }
    } else {
      idInput.value = '';
      titleInput.value = '';
      topicInput.value = 'Algebra';
      contentInput.value = '';
      modalTitle.innerText = 'Create Personal Study Note';
    }
    modal.style.display = 'flex';
  }

  closeNoteModal() {
    document.getElementById('noteModal').style.display = 'none';
  }

  async saveNote() {
    const id = document.getElementById('editNoteId').value;
    const title = document.getElementById('noteTitleInput').value.trim();
    const topic = document.getElementById('noteTopicInput').value;
    const content = document.getElementById('noteContentInput').value.trim();

    if (!title || !content) {
      alert('Please provide a note title and content.');
      return;
    }

    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ id: id || undefined, title, topic, content })
      });
      const data = await res.json();
      if (data.status === 'success') {
        this.closeNoteModal();
        await this.loadStudentNotes();
      } else {
        alert('Failed to save note.');
      }
    } catch (e) {
      alert('Error saving note.');
    }
  }

  async deleteNote(noteId) {
    if (confirm('Are you sure you want to delete this study note?')) {
      try {
        await fetch(`/api/notes/${noteId}`, {
          method: 'DELETE',
          headers: this.getAuthHeaders()
        });
        await this.loadStudentNotes();
      } catch (e) {
        alert('Error deleting note.');
      }
    }
  }

  async addFounderStrategyNote() {
    if (!this.currentUser) {
      this.openAuthModal('login');
      return;
    }
    const title = "Founder Anshul Yadav's Tier-2 Math 75/75 Blueprint";
    const topic = "Math Strategy";
    const content = "Master the 3-Pass Rule:\n1. Pass 1 (Mins 0-12): Lock in all direct Arithmetic & Formula questions (14-16 questions).\n2. Pass 2 (Mins 12-20): Tackle Geometry, Mensuration & Algebra via option elimination and substitution.\n3. Pass 3 (Mins 20-25): Invest remaining minutes into multi-step problems and DI.\n\nNegative Marking Defense: Never guess blindly (+3.0 correct vs -1.0 penalty). Preserving negative marks is what separates top ranks!";

    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ title, topic, content })
      });
      const data = await res.json();
      if (data.status === 'success') {
        alert("✅ Founder Anshul Yadav's strategy note has been saved to your Personal Notes!");
        await this.loadStudentNotes();
        const grid = document.getElementById('studentNotesGrid');
        if (grid) grid.scrollIntoView({ behavior: 'smooth' });
      } else {
        alert('Failed to save note.');
      }
    } catch (e) {
      alert('Error saving note.');
    }
  }

  renderMarkdown(md) {
    if (!md) return '';
    let html = md
      .replace(/^### (.*$)/gim, '<h3>$1</h3>')
      .replace(/^## (.*$)/gim, '<h2>$1</h2>')
      .replace(/^# (.*$)/gim, '<h1>$1</h1>')
      .replace(/\*\*(.*?)\*\*/gim, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/gim, '<em>$1</em>')
      .replace(/`([^`]+)`/gim, '<code>$1</code>')
      .replace(/^\s*-\s+(.*$)/gim, '<li>$1</li>')
      .replace(/\n\n/gim, '<p></p>');

    // Basic Table parsing
    if (html.includes('|')) {
      const lines = html.split('\n');
      let inTable = false;
      let tableHtml = '<div class="table-responsive"><table>';
      const newLines = [];

      for (let l of lines) {
        if (l.trim().startsWith('|') && l.trim().endsWith('|')) {
          if (!inTable) { inTable = true; tableHtml = '<div class="table-responsive"><table>'; }
          if (l.includes('---')) continue;
          const cells = l.split('|').filter(c => c.trim().length > 0);
          tableHtml += '<tr>' + cells.map(c => `<td>${c.trim()}</td>`).join('') + '</tr>';
        } else {
          if (inTable) {
            inTable = false;
            tableHtml += '</table></div>';
            newLines.push(tableHtml);
          }
          newLines.push(l);
        }
      }
      if (inTable) {
        tableHtml += '</table></div>';
        newLines.push(tableHtml);
      }
      html = newLines.join('\n');
    }
    return html;
  }

  // --- Administrator Portal ---
  async loadAdminData() {
    try {
      const [overviewRes, dbRes] = await Promise.all([
        fetch('/api/admin/overview', { headers: this.getAuthHeaders() }),
        fetch('/api/admin/db-status', { headers: this.getAuthHeaders() })
      ]);
      const overview = await overviewRes.json();
      const dbStatus = await dbRes.json();

      document.getElementById('adminTotalStudents').innerText = overview.total_students || 0;
      document.getElementById('adminTotalSubmissions').innerText = overview.total_submissions || 0;
      document.getElementById('adminAvgScore').innerText = overview.avg_score || 0;
      document.getElementById('adminAvgAcc').innerText = `${overview.avg_accuracy || 0}%`;

      const statusBadge = document.getElementById('adminDbStatusBadge');
      if (dbStatus.is_connected) {
        statusBadge.className = 'db-status-pill online';
        statusBadge.innerText = '● Supabase PostgreSQL Connected';
      } else if (dbStatus.supabase_configured) {
        statusBadge.className = 'db-status-pill warning';
        statusBadge.innerText = '● Supabase Configured (Unreachable)';
      } else {
        statusBadge.className = 'db-status-pill';
        statusBadge.innerText = '● Local SQLite Database Active';
      }

      // Render Students Table
      const studentTbody = document.getElementById('adminStudentsTableBody');
      const students = overview.students || [];
      document.getElementById('adminStudentsBadge').innerText = `${students.length} Students`;
      if (students.length === 0) {
        studentTbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#64748b;">No students registered yet.</td></tr>';
      } else {
        studentTbody.innerHTML = students.map(s => `
          <tr>
            <td><strong>${s.full_name}</strong> ${s.role === 'admin' ? '<span class="drop-user-role" style="font-size:9px;">ADMIN</span>' : ''}</td>
            <td>${s.email}</td>
            <td>${s.target_exam || 'SSC CGL 2026'}</td>
            <td>${s.created_at ? new Date(s.created_at).toLocaleDateString() : 'N/A'}</td>
            <td><span class="badge-sample answered">${s.tests_taken || 0}</span></td>
            <td><strong>${s.highest_score !== null ? s.highest_score + ' / 75' : '-'}</strong></td>
          </tr>
        `).join('');
      }

      // Render Submissions Table
      const subTbody = document.getElementById('adminSubmissionsTableBody');
      const subs = overview.recent_submissions || [];
      if (subs.length === 0) {
        subTbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#64748b;">No test submissions yet.</td></tr>';
      } else {
        subTbody.innerHTML = subs.map(sub => `
          <tr>
            <td><strong>${sub.user_name || 'Candidate'}</strong><br><small style="color:#64748b;">${sub.user_email || ''}</small></td>
            <td>${sub.test_title}</td>
            <td><strong class="text-success">${sub.score} / ${sub.max_marks || 75}</strong></td>
            <td>${sub.accuracy}%</td>
            <td>${Math.floor(sub.time_spent_seconds / 60)}m ${sub.time_spent_seconds % 60}s</td>
            <td>${new Date(sub.created_at).toLocaleString()}</td>
          </tr>
        `).join('');
      }
    } catch (e) {
      console.error('Error loading admin overview:', e);
    }
  }

  async saveSupabaseConfig() {
    const url = document.getElementById('adminSupaUrl').value.trim();
    const key = document.getElementById('adminSupaKey').value.trim();
    const msgBox = document.getElementById('adminDbSyncMessage');

    if (!url || !key) {
      alert('Please enter both Supabase Project URL and Key.');
      return;
    }

    msgBox.style.display = 'block';
    msgBox.innerText = 'Testing Supabase connection...';

    try {
      const res = await fetch('/api/admin/db-config', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ supabase_url: url, supabase_key: key })
      });
      const data = await res.json();
      if (data.status === 'success') {
        msgBox.innerText = '✅ ' + data.message;
        msgBox.style.color = '#16a34a';
        await this.loadAdminData();
      } else {
        msgBox.innerText = '❌ ' + (data.error || 'Connection failed.');
        msgBox.style.color = '#dc2626';
      }
    } catch (e) {
      msgBox.innerText = '❌ Network error connecting to Supabase.';
      msgBox.style.color = '#dc2626';
    }
  }

  async syncDataToSupabase() {
    const msgBox = document.getElementById('adminDbSyncMessage');
    msgBox.style.display = 'block';
    msgBox.innerText = 'Synchronizing local records to Supabase PostgreSQL...';

    try {
      const res = await fetch('/api/admin/db-sync', {
        method: 'POST',
        headers: this.getAuthHeaders()
      });
      const data = await res.json();
      if (data.status === 'success') {
        msgBox.innerText = `✅ Sync Complete: ${data.synced} new records uploaded to Supabase cloud.`;
        msgBox.style.color = '#16a34a';
      } else {
        msgBox.innerText = `⚠️ ${data.message || 'Sync skipped. Check Supabase credentials.'}`;
        msgBox.style.color = '#b45309';
      }
    } catch (e) {
      msgBox.innerText = '❌ Sync failed.';
      msgBox.style.color = '#dc2626';
    }
  }

  downloadSupabaseSql() {
    window.open('/data/supabase_schema.sql', '_blank');
  }

  // --- Calculator & Custom Tests ---
  toggleCalculator() {
    const m = document.getElementById('calcModal');
    m.style.display = m.style.display === 'flex' ? 'none' : 'flex';
  }

  calcPress(val) {
    const screen = document.getElementById('calcScreen');
    if (val === 'C') {
      this.calcValue = '0';
    } else if (val === '=') {
      try {
        const clean = this.calcValue.replace(/[^0-9+\-*/().]/g, '');
        this.calcValue = String(eval(clean));
        this.calcResetOnNext = true;
      } catch (e) {
        this.calcValue = 'Error';
      }
    } else if (val === 'sqrt') {
      try {
        const num = parseFloat(this.calcValue);
        this.calcValue = String(Math.sqrt(num));
        this.calcResetOnNext = true;
      } catch (e) {
        this.calcValue = 'Error';
      }
    } else {
      if (this.calcValue === '0' || this.calcResetOnNext) {
        this.calcValue = val;
        this.calcResetOnNext = false;
      } else {
        this.calcValue += val;
      }
    }
    screen.value = this.calcValue;
  }

  openNewTestModal() {
    document.getElementById('newTestModal').style.display = 'flex';
  }

  closeNewTestModal() {
    document.getElementById('newTestModal').style.display = 'none';
  }

  async saveNewTest() {
    const jsonStr = document.getElementById('newTestJson').value.trim();
    const title = document.getElementById('newTestTitle').value.trim();
    const category = document.getElementById('newTestCategory').value.trim() || 'Custom';
    const duration = parseInt(document.getElementById('newTestDuration').value) || 35;

    let payload = null;
    if (jsonStr) {
      try {
        payload = JSON.parse(jsonStr);
      } catch (e) {
        alert('Invalid JSON! Please check syntax.');
        return;
      }
    } else {
      alert('Please provide test questions JSON.');
      return;
    }

    if (title) payload.title = title;
    if (category) payload.category = category;
    if (duration) payload.durationMinutes = duration;

    try {
      const res = await fetch('/api/save-test', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.status === 'success') {
        alert('New test added successfully!');
        this.closeNewTestModal();
        this.loadTestsList();
      } else {
        alert('Failed to save test.');
      }
    } catch (e) {
      alert('Network error while saving test.');
    }
  }

  // --- Testbook CBT Examination Tools & Modal Controls ---
  loadBookmarks() {
    try {
      const raw = localStorage.getItem('cgl_bookmarks');
      this.bookmarkedQuestions = raw ? JSON.parse(raw) : {};
    } catch (e) {
      this.bookmarkedQuestions = {};
    }
  }

  isBookmarked(qIndex) {
    if (!this.currentTest) return false;
    const tId = this.currentTest.id;
    return !!(this.bookmarkedQuestions[tId] && this.bookmarkedQuestions[tId][qIndex]);
  }

  toggleBookmark() {
    if (!this.currentTest) return;
    const tId = this.currentTest.id;
    if (!this.bookmarkedQuestions[tId]) {
      this.bookmarkedQuestions[tId] = {};
    }
    const isBk = !!this.bookmarkedQuestions[tId][this.currentQIndex];
    if (isBk) {
      delete this.bookmarkedQuestions[tId][this.currentQIndex];
    } else {
      this.bookmarkedQuestions[tId][this.currentQIndex] = true;
    }
    try {
      localStorage.setItem('cgl_bookmarks', JSON.stringify(this.bookmarkedQuestions));
    } catch (e) {}
    this.updateBookmarkButton();
  }

  updateBookmarkButton() {
    const btn = document.getElementById('bookmarkBtn');
    const txt = document.getElementById('bookmarkText');
    if (!btn || !txt) return;
    const bk = this.isBookmarked(this.currentQIndex);
    txt.innerText = bk ? '★ Bookmarked' : '☆ Bookmark';
    if (bk) {
      btn.style.color = '#eab308';
      btn.style.borderColor = '#facc15';
      btn.style.fontWeight = '700';
    } else {
      btn.style.color = '';
      btn.style.borderColor = '';
      btn.style.fontWeight = '';
    }
  }

  openQuestionPaperModal() {
    if (!this.currentTest) return;
    const modal = document.getElementById('questionPaperModal');
    const titleEl = document.getElementById('qpTestTitle');
    const listEl = document.getElementById('qpQuestionsList');
    if (!modal || !listEl) return;

    if (titleEl) {
      titleEl.innerText = `${this.currentTest.title} (${this.currentTest.questions.length} Questions)`;
    }

    listEl.innerHTML = '';
    this.currentTest.questions.forEach((q, idx) => {
      const item = document.createElement('div');
      item.className = 'qp-item';

      const isEn = this.language === 'en';
      const isHi = this.language === 'hi';
      let qText = '';
      if (q.question_image) {
        qText = `<img src="${q.question_image}" class="q-image-block" alt="Question ${idx + 1}">`;
      } else if (isEn) {
        qText = q.question_en || q.question_hi || '';
      } else if (isHi) {
        qText = q.question_hi || q.question_en || '';
      } else {
        qText = `<div>${q.question_en || ''}</div>${q.question_hi ? `<div style="margin-top:6px; color:#475569;">${q.question_hi}</div>` : ''}`;
      }

      let optsHtml = '';
      if (q.options && Array.isArray(q.options)) {
        optsHtml = `<div class="qp-item-options">` + q.options.map(o => `<div><strong>(${o.id})</strong> ${o.image ? `<img src="${o.image}" class="opt-image-inline" alt="Option ${o.id}">` : (o.text || '')}</div>`).join('') + `</div>`;
      }

      const userAnsObj = this.userAnswers[idx];
      const hasAns = userAnsObj && userAnsObj.selected;
      const statusBadge = hasAns
        ? `<span style="background:#dcfce7; color:#15803d; font-weight:700; padding:2px 8px; border-radius:12px; font-size:11px;">Answered: (${userAnsObj.selected})</span>`
        : `<span style="background:#f1f5f9; color:#64748b; font-weight:600; padding:2px 8px; border-radius:12px; font-size:11px;">Not Answered</span>`;

      item.innerHTML = `
        <div class="qp-item-header">
          <div style="display:flex; align-items:center; gap:8px;">
            <span>Question ${idx + 1} &bull; ${q.topic || 'Quantitative Aptitude'}</span>
            ${statusBadge}
          </div>
          <button class="btn-jump-q" onclick="app.jumpToQuestion(${idx})">Jump to Q${idx + 1} &rarr;</button>
        </div>
        <div class="qp-item-qtext">${qText}</div>
        ${optsHtml}
      `;
      listEl.appendChild(item);
    });

    modal.style.display = 'flex';
  }

  closeQuestionPaperModal() {
    const modal = document.getElementById('questionPaperModal');
    if (modal) modal.style.display = 'none';
  }

  jumpToQuestion(index) {
    this.closeQuestionPaperModal();
    this.loadQuestion(index);
  }

  openExamInstructionsModal() {
    const modal = document.getElementById('examInstructionsModal');
    if (modal) modal.style.display = 'flex';
  }

  closeExamInstructionsModal() {
    const modal = document.getElementById('examInstructionsModal');
    if (modal) modal.style.display = 'none';
  }

  async openLeaderboardModal() {
    const modal = document.getElementById('leaderboardModal');
    const tbody = document.getElementById('leaderboardTableBody');
    const subtitle = document.getElementById('leaderboardSubtitle');
    if (!modal || !tbody) return;

    modal.style.display = 'flex';
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align:center; padding:30px; color:#64748b;">
          <div style="font-size:24px; margin-bottom:8px;">⏳</div>
          Loading live rankings from database...
        </td>
      </tr>
    `;

    try {
      const res = await fetch('/api/leaderboard', {
        headers: this.getAuthHeaders()
      });
      const data = await res.json();

      if (!Array.isArray(data) || data.length === 0) {
        if (subtitle) {
          subtitle.innerText = 'Live performance rankings based on verified student test submissions';
        }
        tbody.innerHTML = `
          <tr>
            <td colspan="6" style="text-align:center; padding:40px 20px; color:#64748b;">
              <div style="font-size:32px; margin-bottom:12px;">🎯</div>
              <strong style="display:block; font-size:15px; color:#1e293b; margin-bottom:6px;">No Test Submissions Yet</strong>
              <span>Be the first aspirant to complete a mock test and claim AIR Rank #1!</span>
            </td>
          </tr>
        `;
        return;
      }

      if (subtitle) {
        subtitle.innerText = `Live performance rankings based on ${data.length} verified candidate attempt${data.length > 1 ? 's' : ''}`;
      }

      tbody.innerHTML = data.map(item => {
        let medal = '';
        if (item.rank === 1) medal = '🥇 <span class="rank-badge rank-gold">#1</span>';
        else if (item.rank === 2) medal = '🥈 <span class="rank-badge rank-silver">#2</span>';
        else if (item.rank === 3) medal = '🥉 <span class="rank-badge rank-bronze">#3</span>';
        else medal = `<span class="rank-badge" style="color:#64748b; font-weight:700;">#${item.rank}</span>`;

        const youTag = item.isYou ? ' <span style="background:var(--tb-teal); color:#fff; font-size:10px; font-weight:700; padding:2px 6px; border-radius:4px; margin-left:4px;">YOU</span>' : '';
        const rowBg = item.isYou ? 'background:rgba(13, 148, 136, 0.08);' : '';

        return `
          <tr style="${rowBg}">
            <td>${medal}</td>
            <td><strong style="color:#1e293b;">${escapeHtml(item.name)}</strong>${youTag}</td>
            <td><strong style="color:var(--tb-teal);">${item.scoreFormatted}</strong></td>
            <td>${item.accuracyFormatted}</td>
            <td>${item.timeFormatted}</td>
            <td><span style="background:#e0f2fe; color:#0369a1; font-weight:700; padding:2px 8px; border-radius:12px; font-size:12px;">${item.percentileFormatted}</span></td>
          </tr>
        `;
      }).join('');
    } catch (err) {
      console.error('Failed to load leaderboard:', err);
      tbody.innerHTML = `
        <tr>
          <td colspan="6" style="text-align:center; padding:30px; color:#ef4444;">
            Unable to fetch live rankings. Please try again.
          </td>
        </tr>
      `;
    }
  }

  closeLeaderboardModal() {
    const modal = document.getElementById('leaderboardModal');
    if (modal) modal.style.display = 'none';
  }

  toggleFullscreen() {
    const doc = document;
    const docEl = document.documentElement;
    const isFullscreen = doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement;

    if (!isFullscreen) {
      const request = docEl.requestFullscreen || docEl.webkitRequestFullscreen || docEl.mozRequestFullScreen || docEl.msRequestFullscreen;
      if (request) {
        request.call(docEl).then(() => {
          this.updateFullscreenButtons(true);
        }).catch(err => {
          console.log('Fullscreen error:', err);
        });
      }
    } else {
      const exit = doc.exitFullscreen || doc.webkitExitFullscreen || doc.mozCancelFullScreen || doc.msExitFullscreen;
      if (exit) {
        exit.call(doc).then(() => {
          this.updateFullscreenButtons(false);
        }).catch(err => {});
      }
    }
  }

  updateFullscreenButtons(isFullscreen) {
    const btns = [
      document.getElementById('btnGlobalFullscreen'),
      document.getElementById('btnFullscreen')
    ];
    btns.forEach(btn => {
      if (btn) {
        btn.innerHTML = isFullscreen ? '<span>🗗</span> Exit Fullscreen' : '<span>⛶</span> Fullscreen';
        btn.title = isFullscreen ? 'Exit Fullscreen Mode (Esc)' : 'Enter Fullscreen Mode';
      }
    });
  }

  setupFullscreenEvents() {
    const handler = () => {
      const isFullscreen = !!(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement);
      this.updateFullscreenButtons(isFullscreen);
    };
    ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'].forEach(ev => {
      document.addEventListener(ev, handler);
    });
  }

  zoomIn() {
    this.currentZoom = Math.min(1.5, Math.round((this.currentZoom + 0.1) * 10) / 10);
    this.applyZoom();
  }

  zoomOut() {
    this.currentZoom = Math.max(0.7, Math.round((this.currentZoom - 0.1) * 10) / 10);
    this.applyZoom();
  }

  resetZoom() {
    this.currentZoom = 1.0;
    this.applyZoom();
  }

  applyZoom() {
    if ('zoom' in document.body.style) {
      document.body.style.zoom = this.currentZoom;
    } else {
      document.body.style.transform = `scale(${this.currentZoom})`;
      document.body.style.transformOrigin = 'top center';
    }
    const disp = document.getElementById('zoomLevelDisplay');
    if (disp) {
      disp.innerText = `${Math.round(this.currentZoom * 100)}%`;
    }
    localStorage.setItem('cgl_ui_zoom', String(this.currentZoom));
  }

  openFounderModal() {
    const modal = document.getElementById('founderModal');
    if (modal) modal.style.display = 'flex';
  }

  closeFounderModal() {
    const modal = document.getElementById('founderModal');
    if (modal) modal.style.display = 'none';
  }

  changeFontSize(level) {
    this.fontSizeLevel = level;
    const qContent = document.getElementById('questionContentArea');
    if (!qContent) return;
    if (level === -1) {
      qContent.style.fontSize = '13.5px';
    } else if (level === 1) {
      qContent.style.fontSize = '17.5px';
    } else {
      qContent.style.fontSize = '15px';
    }
    const buttons = document.querySelectorAll('#fontControlWrap button');
    if (buttons.length === 3) {
      buttons[0].classList.toggle('active', level === -1);
      buttons[1].classList.toggle('active', level === 0);
      buttons[2].classList.toggle('active', level === 1);
    }
  }

  async pauseTest() {
    if (confirm('Are you sure you want to pause this test and return to the dashboard? Your remaining time and all answered questions are safely saved.')) {
      await this.saveActiveTestProgress();
      this.stopTimer();
      this.showDashboard();
    }
  }
}

const app = new BlackholeApp();
