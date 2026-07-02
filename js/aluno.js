import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  query,
  where
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCE53S7L5trXBwppepOSBohqDlk03c0870",
  authDomain: "escolasancarlo-125d9.firebaseapp.com",
  projectId: "escolasancarlo-125d9",
  storageBucket: "escolasancarlo-125d9.firebasestorage.app",
  messagingSenderId: "672498776370",
  appId: "1:672498776370:web:af164364f4156ad6893f2b",
  measurementId: "G-EHQNQKK61N"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// ===== ESTADO GLOBAL =====
let dbCourses = [];
let currentCourseId = null;
let studentSession = null; // preenchido pelo onAuthStateChanged, com base no usuário autenticado no Firebase

// Converte link do Google Drive para /preview
function normalizeGoogleDriveUrl(url) {
  if (!url) return url;
  if (url.includes('drive.google.com/file') && url.includes('/preview')) return url;
  const byPath = url.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/);
  if (byPath) return `https://drive.google.com/file/d/${byPath[1]}/preview`;
  const byParam = url.match(/[?&]id=([A-Za-z0-9_-]+)/);
  if (byParam) return `https://drive.google.com/file/d/${byParam[1]}/preview`;
  return url;
}

// ===== UTILS DE CADASTRO/LOGIN =====
async function generateMatricula() {
  for (let i = 0; i < 25; i++) {
    const candidate = String(Math.floor(100000 + Math.random() * 900000)); // 6 dígitos
    const snap = await getDoc(doc(db, 'students', candidate));
    if (!snap.exists()) return candidate;
  }
  return String(Date.now()).slice(-6);
}

window.maskCPF = function(el) {
  let v = el.value.replace(/\D/g, '').slice(0, 11);
  v = v.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  el.value = v;
};
window.maskPhone = function(el) {
  let v = el.value.replace(/\D/g, '').slice(0, 11);
  if (v.length > 10) v = v.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3');
  else v = v.replace(/(\d{2})(\d{4})(\d{0,4})/, '($1) $2-$3');
  el.value = v;
};
window.maskCEP = function(el) {
  let v = el.value.replace(/\D/g, '').slice(0, 8);
  v = v.replace(/(\d{5})(\d{1,3})/, '$1-$2');
  el.value = v;
};

window.switchAuthTab = function(tab) {
  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const loginBtn = document.getElementById('tab-login-btn');
  const registerBtn = document.getElementById('tab-register-btn');
  document.getElementById('loginError').classList.add('hidden');
  document.getElementById('registerError').classList.add('hidden');
  if (tab === 'login') {
    loginForm.classList.remove('hidden');
    registerForm.classList.add('hidden');
    loginBtn.classList.add('active');
    registerBtn.classList.remove('active');
  } else {
    loginForm.classList.add('hidden');
    registerForm.classList.remove('hidden');
    registerBtn.classList.add('active');
    loginBtn.classList.remove('active');
  }
};

// ===== AUTENTICAÇÃO DO ALUNO (via Firebase Authentication) =====

// Busca o perfil do aluno em Firestore a partir do uid do Firebase Auth.
// O documento continua indexado pela matrícula (para não quebrar cursos,
// diário, chat, etc.), então guardamos o uid como campo e consultamos por ele.
async function loadStudentProfile(user) {
  const q = query(collection(db, 'students'), where('uid', '==', user.uid));
  const snap = await getDocs(q);
  if (snap.empty) {
    studentSession = null;
    return;
  }
  const studentDoc = snap.docs[0];
  const data = studentDoc.data();
  studentSession = {
    matricula: studentDoc.id,
    firstName: data.firstName,
    lastName: data.lastName,
    name: `${data.firstName} ${data.lastName}`,
    email: data.email,
    cpf: data.cpf,
    phone: data.phone,
    address: data.address,
    cep: data.cep
  };
}

onAuthStateChanged(auth, async (user) => {
  if (user) {
    await loadStudentProfile(user);
    if (!studentSession) {
      // Autenticado no Firebase mas sem perfil correspondente em "students" — por segurança, desloga.
      await signOut(auth);
      return;
    }
    document.getElementById('loginView').classList.add('hidden');
    document.getElementById('dashboardView').classList.remove('hidden');
    document.getElementById('user-name').textContent = studentSession.name.split(' ')[0];
    document.getElementById('user-avatar').textContent = studentSession.name.charAt(0).toUpperCase();
    document.getElementById('dash-matricula').textContent = studentSession.matricula || '—';
    renderStudentCourses();
  } else {
    studentSession = null;
    document.getElementById('loginView').classList.remove('hidden');
    document.getElementById('dashboardView').classList.add('hidden');
  }
});

async function studentLogin(e) {
  e.preventDefault();
  const errorEl = document.getElementById('loginError');
  errorEl.classList.add('hidden');

  const identifier = document.getElementById('login-identifier').value.trim();
  const password = document.getElementById('login-password').value;

  try {
    let email = identifier;

    // Se o identificador não for um e-mail, tratamos como matrícula e
    // buscamos o e-mail correspondente, pois o Firebase Auth exige e-mail para logar.
    if (!identifier.includes('@')) {
      const matriculaSnap = await getDoc(doc(db, 'students', identifier));
      if (!matriculaSnap.exists()) {
        errorEl.textContent = 'Não encontramos uma conta com este e-mail/matrícula. Cadastre-se na aba "Cadastrar".';
        errorEl.classList.remove('hidden');
        return;
      }
      email = matriculaSnap.data().email;
    }

    await signInWithEmailAndPassword(auth, email, password);
    showToast('Login realizado com sucesso!');
  } catch (err) {
    console.error(err);
    errorEl.textContent = 'E-mail/matrícula ou senha incorretos.';
    errorEl.classList.remove('hidden');
  }
}

async function studentRegister(e) {
  e.preventDefault();
  const errorEl = document.getElementById('registerError');
  errorEl.classList.add('hidden');

  const firstName = document.getElementById('reg-firstname').value.trim();
  const lastName = document.getElementById('reg-lastname').value.trim();
  const cpf = document.getElementById('reg-cpf').value.replace(/\D/g, '');
  const phone = document.getElementById('reg-phone').value.trim();
  const cep = document.getElementById('reg-cep').value.trim();
  const address = document.getElementById('reg-address').value.trim();
  const email = document.getElementById('reg-email').value.trim().toLowerCase();
  const password = document.getElementById('reg-password').value;
  const password2 = document.getElementById('reg-password2').value;

  if (cpf.length !== 11) {
    errorEl.textContent = 'Informe um CPF válido, com 11 dígitos.';
    errorEl.classList.remove('hidden');
    return;
  }
  if (password.length < 6) {
    errorEl.textContent = 'A senha deve ter pelo menos 6 caracteres.';
    errorEl.classList.remove('hidden');
    return;
  }
  if (password !== password2) {
    errorEl.textContent = 'As senhas não coincidem.';
    errorEl.classList.remove('hidden');
    return;
  }

  try {
    const emailSnap = await getDocs(query(collection(db, 'students'), where('email', '==', email)));
    if (!emailSnap.empty) {
      errorEl.textContent = 'Já existe uma conta com este e-mail. Faça login na aba "Entrar".';
      errorEl.classList.remove('hidden');
      return;
    }
    const cpfSnap = await getDocs(query(collection(db, 'students'), where('cpf', '==', cpf)));
    if (!cpfSnap.empty) {
      errorEl.textContent = 'Já existe uma conta cadastrada com este CPF.';
      errorEl.classList.remove('hidden');
      return;
    }

    const matricula = await generateMatricula();

    // Cria a conta de verdade no Firebase Authentication
    const cred = await createUserWithEmailAndPassword(auth, email, password);

    const studentData = {
      matricula, firstName, lastName, cpf, phone, cep, address, email,
      uid: cred.user.uid, createdAt: Date.now()
    };
    await setDoc(doc(db, 'students', matricula), studentData);

    // onAuthStateChanged vai carregar o perfil e mostrar o dashboard automaticamente
    document.getElementById('registerForm').reset();
    document.getElementById('matricula-number-display').textContent = matricula;
    document.getElementById('matriculaModal').classList.add('active');
  } catch (err) {
    console.error(err);
    let msg = 'Erro ao cadastrar. Tente novamente em instantes.';
    if (err.code === 'auth/email-already-in-use') msg = 'Já existe uma conta com este e-mail. Faça login na aba "Entrar".';
    else if (err.code === 'auth/weak-password') msg = 'A senha é muito fraca. Use pelo menos 6 caracteres.';
    else if (err.code === 'auth/invalid-email') msg = 'E-mail inválido.';
    errorEl.textContent = msg;
    errorEl.classList.remove('hidden');
  }
}

window.closeMatriculaModal = function() {
  document.getElementById('matriculaModal').classList.remove('active');
};

async function logoutStudent() {
  await signOut(auth);
  showToast('Você saiu da sua conta.');
}

// ===== LISTAGEM DE CURSOS =====
async function renderStudentCourses() {
  const list = document.getElementById('student-courses-list');
  list.classList.remove('hidden');
  document.getElementById('student-course-detail').classList.add('hidden');

  const snap = await getDocs(collection(db, "courses"));
  dbCourses = snap.docs.map(d => ({ firestoreId: d.id, ...d.data() }));

  if (dbCourses.length === 0) {
    list.innerHTML = `
      <div class="col-span-full text-center py-16 bg-[var(--card)] rounded-3xl border border-[var(--border)]">
        <i class="fas fa-book-open text-4xl text-[var(--fg-muted)] mb-4"></i>
        <h3 class="font-display text-2xl font-bold mb-2">Nenhum curso disponível</h3>
        <p class="text-[var(--fg-muted)]">O professor ainda não publicou cursos. Volte em breve!</p>
      </div>
    `;
    return;
  }

  list.innerHTML = dbCourses.map(c => {
    const isEnrolled = (c.students || []).some(s => s.matricula === studentSession.matricula);
    const totalMods = (c.modules || []).length;
    const totalSubs = (c.modules || []).reduce((acc, m) => acc + (m.submodules || []).length, 0);
    return `
      <div class="course-card bg-[var(--card)] border border-[var(--border)] rounded-3xl overflow-hidden flex flex-col cursor-pointer" onclick="openStudentCourse(${c.id})">
        <div class="relative h-40 overflow-hidden">
          <img src="${c.coverImage || `https://picsum.photos/seed/${c.id}/500/300.jpg`}" alt="${c.title}" class="w-full h-full object-cover"/>
          <div class="absolute inset-0 bg-gradient-to-t from-[var(--card)] to-transparent"></div>
        </div>
        <div class="p-6 flex-1 flex flex-col">
          <div class="flex gap-2 mb-2">
            <span class="tag" style="background:var(--accent-glow);color:var(--accent-light);">${c.category}</span>
            <span class="tag" style="background:var(--sage-glow);color:var(--sage);">${c.modality}</span>
          </div>
          <h3 class="font-display text-xl font-bold mb-2">${c.title}</h3>
          <p class="text-sm text-[var(--fg-muted)] flex-1 mb-4">${c.desc || 'Sem descrição'}</p>
          <div class="flex items-center justify-between pt-4 border-t border-[var(--border)]">
            <span class="text-xs text-[var(--fg-muted)]">
              <i class="fas fa-layer-group mr-1"></i>${totalMods} módulo${totalMods !== 1 ? 's' : ''}
              · <i class="fas fa-file-alt ml-1 mr-1"></i>${totalSubs} material${totalSubs !== 1 ? 'is' : ''}
            </span>
            ${isEnrolled ? `<span class="tag" style="background:var(--sage-glow);color:var(--sage);">Inscrito</span>` : `<span class="tag" style="background:var(--accent-glow);color:var(--accent-light);">Acessar</span>`}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

// ===== ABRIR CURSO =====
async function openStudentCourse(id) {
  currentCourseId = id;
  const c = dbCourses.find(c => c.id === id);
  if (!c) return;

  const studentInCourse = (c.students || []).find(s => s.matricula === studentSession.matricula);
  const isBanned = studentInCourse?.banned;
  const isEnrolled = !!studentInCourse;

  document.getElementById('student-courses-list').classList.add('hidden');
  document.getElementById('student-course-detail').classList.remove('hidden');

  if (isBanned) {
    document.getElementById('course-detail-content').innerHTML = `
      <div class="banned-notice">
        <i class="fas fa-ban text-4xl text-[var(--danger)] mb-4"></i>
        <h3 class="font-display text-2xl font-bold mb-2 text-[var(--danger)]">Acesso Suspenso</h3>
        <p class="text-[var(--fg-muted)]">Você foi removido deste curso pelo professor. Entre em contato para mais informações.</p>
      </div>
    `;
    return;
  }

  const anns = (c.announcements || []).slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.createdAt - a.createdAt);
  const totalModules = (c.modules || []).length;

  // Render módulos para o aluno
  const modulesHTML = buildStudentModulesHTML(c);

  document.getElementById('course-detail-content').innerHTML = `
    <div class="flex gap-2 mb-4">
      <span class="tag" style="background:var(--accent-glow);color:var(--accent-light);">${c.category}</span>
      <span class="tag" style="background:var(--sage-glow);color:var(--sage);">${c.modality}</span>
    </div>
    <h2 class="font-display text-3xl font-bold mb-2">${c.title}</h2>
    <p class="text-[var(--fg-muted)] mb-8">${c.desc}</p>

    ${!isEnrolled ? `
      <div class="bg-[var(--bg-warm)] border border-[var(--accent)]/30 rounded-2xl p-6 mb-8 text-center">
        <p class="font-display text-xl font-bold mb-4">Faça sua matrícula</p>
        <button onclick="enrollStudent()" class="btn-primary">Quero Me Inscrever</button>
      </div>
    ` : `
      <!-- Abas: separam Conteúdo, Comunicados do professor e Comentários -->
      <div class="course-tabs mb-8">
        <button class="course-tab active" onclick="switchStudentCourseTab('conteudo', this)"><i class="fas fa-layer-group mr-2"></i>Conteúdo</button>
        <button class="course-tab" onclick="switchStudentCourseTab('comunicados', this)"><i class="fas fa-bullhorn mr-2"></i>Comunicados <span class="tab-badge">${anns.length}</span></button>
        <button class="course-tab" onclick="switchStudentCourseTab('comentarios', this)"><i class="fas fa-comments mr-2"></i>Comentários <span class="tab-badge">${(c.comments || []).length}</span></button>
      </div>

      <!-- ABA: CONTEÚDO (MÓDULOS E SUBMÓDULOS) -->
      <div id="stab-conteudo">
        <div class="flex items-center justify-between mb-5 flex-wrap gap-3">
          <h4 class="font-display text-2xl font-bold">Conteúdo do Curso</h4>
          ${totalModules > 1 ? `
            <button onclick="toggleAllStudentModules()" id="toggle-all-modules-btn" class="btn-secondary py-2 px-4 text-xs">
              <i class="fas fa-compress-alt mr-1"></i>Recolher Todos
            </button>
          ` : ''}
        </div>
        ${modulesHTML}
      </div>

      <!-- ABA: COMUNICADOS DO PROFESSOR -->
      <div id="stab-comunicados" class="hidden">
        <h4 class="font-display text-2xl font-bold mb-5">Comunicados do Professor</h4>
        ${anns.length === 0 ? `
          <p class="text-sm text-[var(--fg-muted)] py-4">Nenhum comunicado publicado ainda.</p>
        ` : anns.map(a => `
          <div class="announcement-item ${a.pinned ? 'pinned' : ''}">
            <div class="flex items-start gap-3">
              ${a.pinned ? '<i class="fas fa-thumbtack text-[var(--gold)] mt-1 flex-shrink-0"></i>' : '<i class="fas fa-bullhorn text-[var(--accent)] mt-1 flex-shrink-0"></i>'}
              <div class="min-w-0">
                <p class="font-semibold text-sm">${a.title}</p>
                <p class="text-xs text-[var(--fg-muted)] mt-0.5">${new Date(a.createdAt).toLocaleDateString('pt-BR', {day:'2-digit', month:'long', year:'numeric'})}</p>
                <p class="text-sm text-[var(--fg-soft)] mt-2 whitespace-pre-wrap">${a.body}</p>
              </div>
            </div>
          </div>
        `).join('')}
      </div>

      <!-- ABA: COMENTÁRIOS -->
      <div id="stab-comentarios" class="hidden">
        <h4 class="font-display text-2xl font-bold mb-5">Comentários</h4>
        <form onsubmit="addComment(event)" class="mb-6">
          <textarea id="comment-text" class="input-field mb-2" rows="2" placeholder="Deixe seu comentário..." required></textarea>
          <button type="submit" class="btn-secondary py-2 px-4 text-sm">Enviar Comentário</button>
        </form>
        <div class="space-y-3">
          ${(c.comments || []).length === 0 ? '<p class="text-sm text-[var(--fg-muted)]">Nenhum comentário ainda.</p>' : (c.comments || []).map(cm => `
            <div class="comment-item">
              <p class="font-semibold text-sm mb-1">${cm.name}</p>
              <p class="text-sm text-[var(--fg-soft)] mb-2">${cm.text}</p>
              ${cm.reply ? `
                <div class="bg-[var(--card-hover)] p-3 rounded-lg mt-2 border-l-2 border-[var(--accent)]">
                  <p class="text-xs text-[var(--accent-light)] font-semibold mb-1">Professor:</p>
                  <p class="text-sm text-[var(--fg-soft)]">${cm.reply}</p>
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>
      </div>
    `}
  `;
}

// ===== ABAS DO CURSO (ALUNO) =====
window.switchStudentCourseTab = function(tab, btn) {
  ['conteudo', 'comunicados', 'comentarios'].forEach(t => {
    const el = document.getElementById('stab-' + t);
    if (el) el.classList.toggle('hidden', t !== tab);
  });
  document.querySelectorAll('#student-course-detail .course-tab').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
};

// ===== RENDERIZA MÓDULOS PARA O ALUNO =====
function buildStudentModulesHTML(c) {
  const modules = c.modules || [];

  if (modules.length === 0) {
    // fallback: cursos legados sem módulos mas com lessons
    if ((c.lessons || []).length > 0) {
      return c.lessons.map(l => renderSubItem(l)).join('');
    }
    return `<p class="text-sm text-[var(--fg-muted)]">O professor ainda não adicionou conteúdos.</p>`;
  }

  // Mecânica de minimizar: o primeiro módulo começa aberto, os demais já minimizados
  return modules.map((mod, modIdx) => {
    const collapsed = modIdx !== 0;
    return `
    <div class="student-module-block mb-4">
      <button class="student-module-header w-full text-left" onclick="toggleStudentModule('smod-${mod.id}', 'schev-${mod.id}')">
        <div class="flex items-center gap-3">
          <div class="w-8 h-8 rounded-lg bg-[var(--accent-glow)] flex items-center justify-center flex-shrink-0">
            <span class="text-xs font-bold text-[var(--accent-light)]">${modIdx + 1}</span>
          </div>
          <div class="flex-1 min-w-0">
            <p class="font-semibold">${mod.title}</p>
            <p class="text-xs text-[var(--fg-muted)]">${(mod.submodules || []).length} material${(mod.submodules || []).length !== 1 ? 'is' : ''}</p>
          </div>
          <i class="fas fa-chevron-down text-[var(--accent)] text-xs transition-transform" id="schev-${mod.id}" style="${collapsed ? 'transform:rotate(-90deg);' : ''}"></i>
        </div>
      </button>
      <div class="student-module-content ${collapsed ? 'collapsed' : ''}" id="smod-${mod.id}">
        ${(mod.submodules || []).length === 0
          ? `<p class="text-xs text-[var(--fg-muted)] px-4 pb-3">Nenhum material neste módulo ainda.</p>`
          : (mod.submodules || []).map(sub => renderSubItem(sub)).join('')
        }
      </div>
    </div>
  `;
  }).join('');
}

function renderSubItem(sub) {
  if (sub.type === 'video') {
    return `
      <div class="sub-item-block">
        <div class="flex items-center gap-2 mb-3">
          <i class="fas fa-play-circle text-[var(--sage)] text-sm"></i>
          <p class="font-medium text-sm">${sub.title}</p>
        </div>
        <div class="video-container">
          <iframe src="${sub.link}" allowfullscreen></iframe>
        </div>
      </div>
    `;
  } else {
    return `
      <div class="sub-item-block">
        <div class="flex items-center justify-between mb-2">
          <div class="flex items-center gap-2">
            <i class="fas fa-file-pdf text-[var(--gold)] text-sm"></i>
            <p class="font-medium text-sm">${sub.title}</p>
          </div>
          <a href="${sub.link}" target="_blank" class="text-xs text-[var(--accent-light)] hover:underline"><i class="fas fa-external-link-alt mr-1"></i>Abrir</a>
        </div>
        <div class="pdf-viewer-wrap">
          <iframe src="${normalizeGoogleDriveUrl(sub.link)}" class="pdf-iframe" title="PDF: ${sub.title}"></iframe>
        </div>
      </div>
    `;
  }
}

// Minimiza/expande um único módulo do aluno
window.toggleStudentModule = function(contentId, chevId) {
  const content = document.getElementById(contentId);
  const chev = document.getElementById(chevId);
  if (!content) return;
  const collapsed = content.classList.toggle('collapsed');
  if (chev) chev.style.transform = collapsed ? 'rotate(-90deg)' : 'rotate(0deg)';
  syncToggleAllButtonLabel();
};

// Minimiza/expande todos os módulos do curso de uma vez
window.toggleAllStudentModules = function() {
  const contents = document.querySelectorAll('#student-course-detail .student-module-content');
  if (contents.length === 0) return;
  const anyExpanded = Array.from(contents).some(el => !el.classList.contains('collapsed'));

  contents.forEach(el => {
    const chev = document.getElementById(el.id.replace('smod-', 'schev-'));
    if (anyExpanded) {
      el.classList.add('collapsed');
      if (chev) chev.style.transform = 'rotate(-90deg)';
    } else {
      el.classList.remove('collapsed');
      if (chev) chev.style.transform = 'rotate(0deg)';
    }
  });

  updateToggleAllButtonLabel(!anyExpanded);
};

function updateToggleAllButtonLabel(expanded) {
  const btn = document.getElementById('toggle-all-modules-btn');
  if (!btn) return;
  btn.innerHTML = expanded
    ? '<i class="fas fa-compress-alt mr-1"></i>Recolher Todos'
    : '<i class="fas fa-expand-alt mr-1"></i>Expandir Todos';
}

// Mantém o rótulo do botão "Recolher/Expandir Todos" coerente após ações individuais
function syncToggleAllButtonLabel() {
  const contents = document.querySelectorAll('#student-course-detail .student-module-content');
  if (contents.length === 0) return;
  const anyExpanded = Array.from(contents).some(el => !el.classList.contains('collapsed'));
  updateToggleAllButtonLabel(anyExpanded);
}

async function enrollStudent() {
  const c = dbCourses.find(c => c.id === currentCourseId);
  const newStudent = {
    id: Date.now(),
    name: studentSession.name,
    email: studentSession.email,
    matricula: studentSession.matricula,
    present: false,
    banned: false
  };
  c.students = [...(c.students || []), newStudent];
  await updateDoc(doc(db, "courses", c.firestoreId), { students: c.students });
  showToast('Matrícula realizada!');
  openStudentCourse(currentCourseId);
}

async function addComment(e) {
  e.preventDefault();
  const text = document.getElementById('comment-text').value;
  const c = dbCourses.find(c => c.id === currentCourseId);
  const comment = { id: Date.now(), name: studentSession.name, text, reply: null };
  c.comments = [...(c.comments || []), comment];
  await updateDoc(doc(db, "courses", c.firestoreId), { comments: c.comments });
  showToast('Comentário enviado!');
  openStudentCourse(currentCourseId);
}

function backToStudentCourses() {
  renderStudentCourses();
}

// ===== CHAT PRIVADO =====
async function openStudentChat() {
  document.getElementById('chat-subtitle').textContent = studentSession.email;
  document.getElementById('chatModal').classList.remove('hidden');
  document.getElementById('chatModal').classList.add('active');
  await renderChatMessages();
}

function closeChat() {
  document.getElementById('chatModal').classList.remove('active');
  setTimeout(() => {
    document.getElementById('chatModal').classList.add('hidden');
  }, 300);
}

async function renderChatMessages() {
  const body = document.getElementById('chat-body');
  const chatDoc = await getDoc(doc(db, "chats", studentSession.email));
  const messages = chatDoc.exists() ? (chatDoc.data().messages || []) : [];

  if (messages.length === 0) {
    body.innerHTML = `<p class="text-center text-[var(--fg-muted)] text-sm m-auto">Nenhuma mensagem. Chame o professor!</p>`;
    return;
  }
  body.innerHTML = messages.map(m => `
    <div class="chat-bubble ${m.sender === 'prof' ? 'prof' : 'student'}">${m.text}</div>
  `).join('');
  body.scrollTop = body.scrollHeight;
}

async function sendChatMessage(e) {
  e.preventDefault();
  const input = document.getElementById('chat-input');
  const text = input.value.trim();
  if (!text) return;

  const chatRef = doc(db, "chats", studentSession.email);
  const chatDoc = await getDoc(chatRef);
  const messages = chatDoc.exists() ? (chatDoc.data().messages || []) : [];
  messages.push({ sender: 'student', text, time: Date.now() });

  await setDoc(chatRef, { id: studentSession.email, messages }, { merge: true });
  input.value = '';
  await renderChatMessages();
}

// ===== UTILS =====
function showToast(msg) {
  const toast = document.getElementById('toast');
  document.getElementById('toast-msg').textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3000);
}

document.getElementById('chatModal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeChat();
});

// ===== RECUPERAR SENHA (via Firebase Auth: link enviado por e-mail) =====
function openForgotPassword() {
  document.getElementById('forgotError').classList.add('hidden');
  document.getElementById('forgotSuccess').classList.add('hidden');
  document.getElementById('forgot-identifier').value = '';
  document.getElementById('forgotPasswordModal').classList.add('active');
}

function closeForgotPassword() {
  document.getElementById('forgotPasswordModal').classList.remove('active');
}

async function verifyForgotIdentity() {
  const errorEl = document.getElementById('forgotError');
  const successEl = document.getElementById('forgotSuccess');
  errorEl.classList.add('hidden');
  successEl.classList.add('hidden');

  const identifier = document.getElementById('forgot-identifier').value.trim();
  if (!identifier) {
    errorEl.textContent = 'Informe seu e-mail ou matrícula.';
    errorEl.classList.remove('hidden');
    return;
  }

  try {
    let email = identifier;
    if (!identifier.includes('@')) {
      const snap = await getDoc(doc(db, 'students', identifier));
      if (!snap.exists()) {
        errorEl.textContent = 'Não encontramos uma conta com esses dados.';
        errorEl.classList.remove('hidden');
        return;
      }
      email = snap.data().email;
    }

    await sendPasswordResetEmail(auth, email);
    successEl.textContent = 'Enviamos um link de redefinição de senha para o seu e-mail. Verifique também a caixa de spam.';
    successEl.classList.remove('hidden');
  } catch (err) {
    console.error(err);
    errorEl.textContent = 'Não encontramos uma conta com esses dados.';
    errorEl.classList.remove('hidden');
  }
}

document.getElementById('forgotPasswordModal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeForgotPassword();
});

// ===== MEU PERFIL (ALUNO) =====
async function openMyProfile() {
  document.getElementById('myp-name').textContent = studentSession.name;
  document.getElementById('myp-matricula').textContent = studentSession.matricula || '—';
  document.getElementById('myp-email').textContent = studentSession.email || '—';
  document.getElementById('myp-phone').textContent = studentSession.phone || '—';
  document.getElementById('myp-cpf').textContent = studentSession.cpf
    ? studentSession.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
    : '—';
  document.getElementById('myp-cep').textContent = studentSession.cep || '—';
  document.getElementById('myp-address').textContent = studentSession.address || '—';
  document.getElementById('myp-bio').value = '';

  try {
    const snap = await getDoc(doc(db, 'students', studentSession.matricula));
    if (snap.exists()) {
      document.getElementById('myp-bio').value = snap.data().bio || '';
    }
  } catch (err) {
    console.error(err);
  }

  // Garante que os cursos estão carregados
  if (dbCourses.length === 0) {
    const snap = await getDocs(collection(db, 'courses'));
    dbCourses = snap.docs.map(d => ({ firestoreId: d.id, ...d.data() }));
  }

  const myCourses = dbCourses.filter(c => (c.students || []).some(s => s.matricula === studentSession.matricula));
  const coursesEl = document.getElementById('myp-courses');
  if (myCourses.length === 0) {
    coursesEl.innerHTML = `<p class="text-sm text-[var(--fg-muted)]">Você ainda não está matriculado em nenhum curso.</p>`;
  } else {
    coursesEl.innerHTML = myCourses.map(c => {
      const info = (c.students || []).find(s => s.matricula === studentSession.matricula);
      return `
        <div class="bg-[var(--bg)] border border-[var(--border)] rounded-xl p-4 flex items-center justify-between gap-3 flex-wrap">
          <div>
            <p class="font-semibold text-sm">${c.title}</p>
            <p class="text-xs text-[var(--fg-muted)]">${c.category} · ${c.modality}</p>
          </div>
          ${info?.banned
            ? '<span class="tag" style="background:rgba(198,65,77,0.15);color:var(--danger);">Suspenso</span>'
            : '<span class="tag" style="background:var(--sage-glow);color:var(--sage);">Matriculado</span>'
          }
        </div>
      `;
    }).join('');
  }

  document.getElementById('myProfileModal').classList.add('active');
}

function closeMyProfile() {
  document.getElementById('myProfileModal').classList.remove('active');
}

async function saveMyBio() {
  const bio = document.getElementById('myp-bio').value.trim();
  try {
    await setDoc(doc(db, 'students', studentSession.matricula), { bio }, { merge: true });
    showToast('Bio atualizada com sucesso!');
  } catch (err) {
    console.error(err);
    showToast('Erro ao salvar a bio. Tente novamente.');
  }
}

document.getElementById('myProfileModal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeMyProfile();
});

// ===== MEU DIÁRIO (ALUNO) — somente as anotações marcadas como visíveis pelo professor =====
async function openMyDiary() {
  const container = document.getElementById('myp-diary');
  container.innerHTML = `<p class="text-sm text-[var(--fg-muted)] text-center py-8">Carregando...</p>`;
  document.getElementById('myDiaryModal').classList.add('active');

  try {
    const snap = await getDoc(doc(db, 'students', studentSession.matricula));
    const diary = (snap.exists() && snap.data().diary) || [];
    const visibleEntries = diary
      .filter(e => e.visible)
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));

    if (visibleEntries.length === 0) {
      container.innerHTML = `<p class="text-sm text-[var(--fg-muted)] text-center py-8">Nenhuma anotação compartilhada com você ainda.</p>`;
      return;
    }

    container.innerHTML = visibleEntries.map(e => `
      <div class="bg-[var(--bg)] border border-[var(--border)] rounded-2xl p-4">
        <p class="text-xs text-[var(--fg-muted)] mb-1">${e.date ? formatDiaryDate(e.date) : ''}</p>
        <p class="font-semibold text-sm mb-2">${e.lesson || 'Anotação'}</p>
        ${e.content ? `<p class="text-sm text-[var(--fg-soft)] mb-1"><strong>Conteúdo trabalhado:</strong> ${e.content}</p>` : ''}
        ${e.aspects ? `<p class="text-sm text-[var(--fg-soft)] mb-1"><strong>Aspectos notados:</strong> ${e.aspects}</p>` : ''}
        ${e.notes ? `<p class="text-sm text-[var(--fg-soft)]"><strong>Observações:</strong> ${e.notes}</p>` : ''}
      </div>
    `).join('');
  } catch (err) {
    console.error(err);
    container.innerHTML = `<p class="text-sm text-[var(--danger)] text-center py-8">Erro ao carregar o diário. Tente novamente.</p>`;
  }
}

function formatDiaryDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function closeMyDiary() {
  document.getElementById('myDiaryModal').classList.remove('active');
}

document.getElementById('myDiaryModal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeMyDiary();
});

// Expõe funções no escopo global
window.studentLogin = studentLogin;
window.studentRegister = studentRegister;
window.logoutStudent = logoutStudent;
window.openStudentCourse = openStudentCourse;
window.enrollStudent = enrollStudent;
window.addComment = addComment;
window.backToStudentCourses = backToStudentCourses;
window.openStudentChat = openStudentChat;
window.closeChat = closeChat;
window.sendChatMessage = sendChatMessage;
window.openForgotPassword = openForgotPassword;
window.closeForgotPassword = closeForgotPassword;
window.verifyForgotIdentity = verifyForgotIdentity;
window.openMyProfile = openMyProfile;
window.closeMyProfile = closeMyProfile;
window.saveMyBio = saveMyBio;
window.openMyDiary = openMyDiary;
window.closeMyDiary = closeMyDiary;
