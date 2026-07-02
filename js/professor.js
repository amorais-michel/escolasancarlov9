import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  arrayUnion,
  arrayRemove,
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
let dbProducts = [];
let dbRequests = [];
let currentCourseId = null;
let currentChatId = null;
let currentModuleId = null; // módulo selecionado para adicionar submódulo
let professorProfile = null; // dados de perfil do professor logado (nome, matrícula, bio, telefone)

// ===== UTILS DE MÍDIA =====
function normalizeYouTubeUrl(url) {
  if (!url) return url;
  if (url.includes('youtube.com/embed/') || url.includes('youtu.be/embed/')) return url;
  const short = url.match(/youtu\.be\/([A-Za-z0-9_-]{11})/);
  if (short) return `https://www.youtube.com/embed/${short[1]}`;
  const watch = url.match(/[?&]v=([A-Za-z0-9_-]{11})/);
  if (watch) return `https://www.youtube.com/embed/${watch[1]}`;
  const shorts = url.match(/youtube\.com\/shorts\/([A-Za-z0-9_-]{11})/);
  if (shorts) return `https://www.youtube.com/embed/${shorts[1]}`;
  return url;
}

function normalizeGoogleDriveUrl(url) {
  if (!url) return url;
  if (url.includes('drive.google.com/file') && url.includes('/preview')) return url;
  const byPath = url.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/);
  if (byPath) return `https://drive.google.com/file/d/${byPath[1]}/preview`;
  const byParam = url.match(/[?&]id=([A-Za-z0-9_-]+)/);
  if (byParam) return `https://drive.google.com/file/d/${byParam[1]}/preview`;
  return url;
}

// ===== CARREGA DADOS DO FIRESTORE =====
async function loadData() {
  const [coursesSnap, productsSnap, requestsSnap] = await Promise.all([
    getDocs(collection(db, "courses")),
    getDocs(collection(db, "products")),
    getDocs(collection(db, "requests"))
  ]);
  dbCourses = coursesSnap.docs.map(d => ({ firestoreId: d.id, ...d.data() }));
  dbProducts = productsSnap.docs.map(d => ({ firestoreId: d.id, ...d.data() }));
  dbRequests = requestsSnap.docs.map(d => ({ firestoreId: d.id, ...d.data() }));
}

// ===== PERFIL DO PROFESSOR (matrícula, bio, dados editáveis) =====
async function generateProfessorMatricula() {
  for (let i = 0; i < 25; i++) {
    const candidate = String(Math.floor(100000 + Math.random() * 900000)); // 6 dígitos
    const snap = await getDocs(query(collection(db, 'professors'), where('matricula', '==', candidate)));
    if (snap.empty) return candidate;
  }
  return String(Date.now()).slice(-6);
}

// Garante que todo professor já existente (autenticado via Firebase Auth) tenha
// um documento de perfil em "professors", com matrícula e bio. Se não existir, cria.
async function ensureProfessorProfile(user) {
  const ref = doc(db, 'professors', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      professorProfile = { id: user.uid, ...snap.data() };
      // Compatibilidade: professores criados antes deste recurso podem não ter matrícula/bio
      const patch = {};
      if (!professorProfile.matricula) patch.matricula = await generateProfessorMatricula();
      if (professorProfile.bio === undefined) patch.bio = '';
      if (!professorProfile.name) patch.name = (user.email || 'Professor').split('@')[0];
      if (!professorProfile.email) patch.email = user.email || '';
      if (Object.keys(patch).length > 0) {
        await updateDoc(ref, patch);
        professorProfile = { ...professorProfile, ...patch };
      }
    } else {
      const matricula = await generateProfessorMatricula();
      professorProfile = {
        id: user.uid,
        matricula,
        name: (user.email || 'Professor').split('@')[0],
        email: user.email || '',
        phone: '',
        bio: '',
        createdAt: Date.now()
      };
      const { id, ...toSave } = professorProfile;
      await setDoc(ref, toSave);
    }
  } catch (err) {
    console.error(err);
    professorProfile = { id: user.uid, matricula: '—', name: (user.email || 'Professor').split('@')[0], email: user.email || '', phone: '', bio: '' };
  }
  updateProfessorHeaderName();
}

function updateProfessorHeaderName() {
  const el = document.getElementById('overview-welcome');
  if (el && professorProfile) el.textContent = `Bem-vindo, ${professorProfile.name}`;
}

// ===== AUTENTICAÇÃO =====
onAuthStateChanged(auth, async (user) => {
  if (user) {
    await ensureProfessorProfile(user);
    await loadData();
    document.getElementById('loginView').classList.add('hidden');
    document.getElementById('dashboardView').classList.remove('hidden');
    updateOverview();
    renderCourses();
    renderProducts();
    renderRequests();
  } else {
    document.getElementById('loginView').classList.remove('hidden');
    document.getElementById('dashboardView').classList.add('hidden');
    professorProfile = null;
  }
});

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('loginError');
  try {
    await signInWithEmailAndPassword(auth, document.getElementById('login-email').value, document.getElementById('login-password').value);
    errorEl.classList.add('hidden');
    showToast('Login realizado com sucesso!');
  } catch (error) {
    errorEl.textContent = "E-mail ou senha inválidos. Verifique suas credenciais.";
    errorEl.classList.remove('hidden');
  }
});

window.logout = async function() {
  await signOut(auth);
  showToast('Você saiu da sua conta.');
};

// ===== NAVEGAÇÃO DAS ABAS =====
window.showSection = function(section, btn) {
  document.querySelectorAll('[id^="section-"]').forEach(s => s.classList.add('hidden'));
  document.getElementById(`section-${section}`).classList.remove('hidden');
  document.querySelectorAll('.sidebar-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  if (section === 'overview') updateOverview();
  if (section === 'cursos') backToCourses();
  if (section === 'produtos') backToProducts();
  if (section === 'solicitacoes') renderRequests();
  if (section === 'alunos') renderAllStudents();
};

// ===== 1. VISÃO GERAL =====
function updateOverview() {
  document.getElementById('stat-cursos').textContent = dbCourses.length;
  document.getElementById('stat-produtos').textContent = dbProducts.length;
  let totalAlunos = 0;
  dbCourses.forEach(c => totalAlunos += (c.students || []).filter(s => !s.banned).length);
  document.getElementById('stat-alunos').textContent = totalAlunos;
  document.getElementById('stat-solicitacoes').textContent = dbRequests.filter(r => r.status === 'Pendente').length;
}

// ===== 2. CRUD DE CURSOS =====
window.showCreateCourse = function() {
  document.getElementById('course-list-view').classList.add('hidden');
  document.getElementById('course-create-view').classList.remove('hidden');
};

window.backToCourses = function() {
  document.getElementById('course-create-view').classList.add('hidden');
  document.getElementById('course-detail-view').classList.add('hidden');
  document.getElementById('course-list-view').classList.remove('hidden');
  renderCourses();
};

window.previewCourseCover = function() {
  const url = document.getElementById('course-cover').value.trim();
  const img = document.getElementById('course-cover-preview');
  if (url) {
    img.src = url;
    img.classList.remove('hidden');
  } else {
    img.classList.add('hidden');
  }
};

window.createCourse = async function(e) {
  e.preventDefault();
  const id = Date.now();
  const course = {
    id,
    title: document.getElementById('course-title').value,
    desc: document.getElementById('course-desc').value,
    modality: document.getElementById('course-modality').value,
    category: document.getElementById('course-category').value,
    coverImage: document.getElementById('course-cover').value.trim(),
    modules: [],      // NOVO: lista de módulos (cada módulo tem submodules[])
    lessons: [],      // mantido para compatibilidade legada
    students: [],
    comments: [],
    announcements: []
  };
  await setDoc(doc(db, "courses", String(id)), course);
  dbCourses.push({ firestoreId: String(id), ...course });
  e.target.reset();
  document.getElementById('course-cover-preview').classList.add('hidden');
  backToCourses();
  showToast('Curso criado com sucesso!');
};

window.saveCourseCover = async function(id) {
  const url = document.getElementById('course-cover-edit').value.trim();
  await updateDoc(doc(db, "courses", String(id)), { coverImage: url });
  const idx = dbCourses.findIndex(c => c.id === id);
  if (idx > -1) dbCourses[idx].coverImage = url;
  showToast('Foto de capa atualizada!');
  openCourse(id);
};

function renderCourses() {
  const container = document.getElementById('courses-container');
  if (dbCourses.length === 0) {
    container.innerHTML = `<p class="text-[var(--fg-muted)] text-center py-10">Nenhum curso criado ainda.</p>`;
    return;
  }
  container.innerHTML = dbCourses.map(c => {
    const totalMods = (c.modules || []).length;
    const totalSubs = (c.modules || []).reduce((acc, m) => acc + (m.submodules || []).length, 0);
    const totalAlunos = (c.students || []).filter(s => !s.banned).length;
    return `
    <div class="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 flex justify-between items-center cursor-pointer hover:border-[var(--accent)] transition-colors" onclick="openCourse(${c.id})">
      <div class="flex items-center gap-4">
        ${c.coverImage ? `<img src="${c.coverImage}" class="w-16 h-16 rounded-xl object-cover flex-shrink-0" alt="${c.title}"/>` : ''}
        <div>
          <div class="flex gap-2 mb-2">
            <span class="tag" style="background:var(--accent-glow);color:var(--accent-light);">${c.category}</span>
            <span class="tag" style="background:var(--sage-glow);color:var(--sage);">${c.modality}</span>
          </div>
          <h3 class="font-display text-2xl font-bold mb-1">${c.title}</h3>
          <div class="flex gap-4 mt-2 text-xs text-[var(--fg-muted)]">
            <span><i class="fas fa-layer-group mr-1"></i> ${totalMods} Módulo${totalMods !== 1 ? 's' : ''}</span>
            <span><i class="fas fa-file-alt mr-1"></i> ${totalSubs} Material${totalSubs !== 1 ? 'is' : ''}</span>
            <span><i class="fas fa-users mr-1"></i> ${totalAlunos} Aluno${totalAlunos !== 1 ? 's' : ''}</span>
          </div>
        </div>
      </div>
      <i class="fas fa-arrow-right text-[var(--accent)]"></i>
    </div>
  `}).join('');
}

// ===== 2b. CRUD DE AULAS E PREÇOS (ANÚNCIOS / PRODUTOS) =====
// São cards simples de "aula avulsa" ou promoção (com preço) que aparecem na
// página inicial do site, diferentes dos Cursos completos (que têm módulos/aulas).
window.previewProductCover = function() {
  const url = document.getElementById('product-cover').value.trim();
  const img = document.getElementById('product-cover-preview');
  if (url) {
    img.src = url;
    img.classList.remove('hidden');
  } else {
    img.classList.add('hidden');
  }
};

window.showCreateProduct = function(editId) {
  document.getElementById('product-list-view').classList.add('hidden');
  document.getElementById('product-create-view').classList.remove('hidden');

  const form = document.getElementById('productForm');
  form.reset();
  document.getElementById('product-edit-id').value = '';
  document.getElementById('product-cover-preview').classList.add('hidden');
  document.getElementById('product-form-title').textContent = 'Novo Anúncio';
  document.getElementById('product-submit-btn').textContent = 'Criar Anúncio';

  if (editId) {
    const p = dbProducts.find(x => x.firestoreId === editId);
    if (p) {
      document.getElementById('product-edit-id').value = editId;
      document.getElementById('product-title').value = p.title || '';
      document.getElementById('product-desc').value = p.desc || '';
      document.getElementById('product-category').value = p.category || 'Canto';
      document.getElementById('product-duration').value = p.duration || '';
      document.getElementById('product-price').value = p.price || '';
      document.getElementById('product-priceinfo').value = p.priceInfo || '';
      document.getElementById('product-cover').value = p.coverImage || '';
      if (p.coverImage) {
        document.getElementById('product-cover-preview').src = p.coverImage;
        document.getElementById('product-cover-preview').classList.remove('hidden');
      }
      document.getElementById('product-form-title').textContent = 'Editar Anúncio';
      document.getElementById('product-submit-btn').textContent = 'Salvar Alterações';
    }
  }
};

window.backToProducts = function() {
  document.getElementById('product-create-view').classList.add('hidden');
  document.getElementById('product-list-view').classList.remove('hidden');
  renderProducts();
};

window.saveProduct = async function(e) {
  e.preventDefault();
  const editId = document.getElementById('product-edit-id').value;
  const data = {
    title: document.getElementById('product-title').value,
    desc: document.getElementById('product-desc').value,
    category: document.getElementById('product-category').value,
    duration: document.getElementById('product-duration').value,
    price: document.getElementById('product-price').value,
    priceInfo: document.getElementById('product-priceinfo').value,
    coverImage: document.getElementById('product-cover').value.trim()
  };

  if (editId) {
    await updateDoc(doc(db, "products", editId), data);
    const idx = dbProducts.findIndex(p => p.firestoreId === editId);
    if (idx > -1) dbProducts[idx] = { ...dbProducts[idx], ...data };
    showToast('Anúncio atualizado com sucesso!');
  } else {
    const id = String(Date.now());
    const product = { id, ...data, createdAt: Date.now() };
    await setDoc(doc(db, "products", id), product);
    dbProducts.push({ firestoreId: id, ...product });
    showToast('Anúncio criado com sucesso!');
  }
  backToProducts();
  updateOverview();
};

function renderProducts() {
  const container = document.getElementById('products-container');
  if (!container) return;
  if (dbProducts.length === 0) {
    container.innerHTML = `<p class="text-[var(--fg-muted)] text-center py-10">Nenhum anúncio criado ainda. Clique em "Novo Anúncio" para criar o primeiro.</p>`;
    return;
  }
  container.innerHTML = dbProducts.map(p => `
    <div class="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 flex justify-between items-center gap-4 flex-wrap">
      <div class="flex items-center gap-4 flex-1 min-w-[200px]">
        ${p.coverImage ? `<img src="${p.coverImage}" class="w-16 h-16 rounded-xl object-cover flex-shrink-0" alt="${p.title}"/>` : ''}
        <div>
          <div class="flex gap-2 mb-2">
            <span class="tag" style="background:var(--accent-glow);color:var(--accent-light);">${p.category || 'Aula'}</span>
          </div>
          <h3 class="font-display text-2xl font-bold mb-1">${p.title}</h3>
          <p class="text-sm text-[var(--fg-muted)] mt-1"><span class="text-[var(--accent-light)] font-semibold">${p.price || ''}</span>${p.priceInfo ? ' · ' + p.priceInfo : ''}</p>
        </div>
      </div>
      <div class="flex gap-2 flex-shrink-0">
        <button onclick="showCreateProduct('${p.firestoreId}')" class="p-3 rounded-xl text-[var(--fg-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--accent-light)] transition-colors" title="Editar"><i class="fas fa-pen"></i></button>
        <button onclick="deleteProduct('${p.firestoreId}')" class="p-3 rounded-xl text-[var(--danger)] hover:bg-[var(--danger-glow)] transition-colors" title="Excluir"><i class="fas fa-trash"></i></button>
      </div>
    </div>
  `).join('');
}

window.deleteProduct = async function(firestoreId) {
  if (!confirm('Tem certeza que deseja excluir este anúncio? Ele deixará de aparecer no site.')) return;
  await deleteDoc(doc(db, "products", firestoreId));
  dbProducts = dbProducts.filter(p => p.firestoreId !== firestoreId);
  renderProducts();
  updateOverview();
  showToast('Anúncio excluído.');
};

// ===== RENDERIZA MÓDULOS NA ABA MATERIAIS =====
function renderModulesHTML(c) {
  const modules = c.modules || [];
  if (modules.length === 0) {
    return `<p class="text-sm text-[var(--fg-muted)] py-4">Nenhum módulo criado ainda. Crie um módulo abaixo.</p>`;
  }
  return modules.map((mod, modIdx) => `
    <div class="module-block" id="module-${mod.id}">
      <div class="module-header" onclick="toggleModule('${mod.id}')">
        <div class="flex items-center gap-3 flex-1 min-w-0">
          <i class="fas fa-chevron-down module-chevron text-[var(--accent)] text-xs transition-transform" id="chev-${mod.id}"></i>
          <div class="w-8 h-8 rounded-lg bg-[var(--accent-glow)] flex items-center justify-center flex-shrink-0">
            <span class="text-xs font-bold text-[var(--accent-light)]">${modIdx + 1}</span>
          </div>
          <div class="min-w-0">
            <p class="font-semibold text-sm">${mod.title}</p>
            <p class="text-xs text-[var(--fg-muted)] mt-0.5">${(mod.submodules || []).length} material${(mod.submodules || []).length !== 1 ? 'is' : ''}</p>
          </div>
        </div>
        <div class="flex gap-1 flex-shrink-0" onclick="event.stopPropagation()">
          <button onclick="openAddSubmodule('${mod.id}')" class="p-2 rounded-lg text-xs text-[var(--sage)] hover:bg-[var(--sage-glow)] transition-colors" title="Adicionar material">
            <i class="fas fa-plus"></i>
          </button>
          <button onclick="deleteModule('${mod.id}')" class="p-2 rounded-lg text-xs text-[var(--danger)] hover:bg-[var(--danger-glow)] transition-colors" title="Excluir módulo">
            <i class="fas fa-trash"></i>
          </button>
        </div>
      </div>

      <div class="module-content" id="modcontent-${mod.id}">
        ${(mod.submodules || []).length === 0
          ? `<p class="text-xs text-[var(--fg-muted)] px-4 pb-3">Nenhum material ainda. Clique em + para adicionar.</p>`
          : (mod.submodules || []).map((sub, subIdx) => `
            <div class="submodule-item">
              <div class="flex items-center gap-3 flex-1 min-w-0">
                <span class="text-xs text-[var(--fg-muted)] w-5 text-center">${subIdx + 1}</span>
                <i class="fas ${sub.type === 'video' ? 'fa-play-circle text-[var(--sage)]' : 'fa-file-pdf text-[var(--gold)]'} text-sm flex-shrink-0"></i>
                <div class="min-w-0">
                  <p class="text-sm font-medium truncate">${sub.title}</p>
                  <p class="text-xs text-[var(--fg-muted)] truncate">${sub.link}</p>
                </div>
              </div>
              <button onclick="deleteSubmodule('${mod.id}', ${sub.id})" class="text-[var(--danger)] text-xs flex-shrink-0 p-1.5 hover:bg-[var(--danger-glow)] rounded-lg transition-colors" title="Remover">
                <i class="fas fa-trash"></i>
              </button>
            </div>
          `).join('')}

        <!-- Formulário inline de novo submódulo (oculto por padrão) -->
        <div class="submodule-form hidden" id="subform-${mod.id}">
          <div class="grid md:grid-cols-2 gap-2 mb-2">
            <div>
              <label class="text-xs text-[var(--fg-muted)] block mb-1">Tipo</label>
              <select id="sub-type-${mod.id}" class="input-field text-sm py-2" onchange="updateSubPlaceholder('${mod.id}', this)">
                <option value="video">▶ Vídeo YouTube</option>
                <option value="pdf">📄 PDF (Google Drive)</option>
              </select>
            </div>
            <div>
              <label class="text-xs text-[var(--fg-muted)] block mb-1">Título do material</label>
              <input type="text" id="sub-title-${mod.id}" class="input-field text-sm py-2" placeholder="Ex: Aula 1 — Introdução"/>
            </div>
          </div>
          <div class="mb-2">
            <label class="text-xs text-[var(--fg-muted)] block mb-1" id="sub-linklabel-${mod.id}">Link do YouTube</label>
            <input type="url" id="sub-link-${mod.id}" class="input-field text-sm py-2" placeholder="https://youtube.com/watch?v=..."/>
          </div>
          <div class="flex gap-2">
            <button onclick="saveSubmodule('${mod.id}')" class="btn-sage py-2 px-4 text-xs flex-1"><i class="fas fa-check mr-1"></i>Salvar Material</button>
            <button onclick="cancelSubmodule('${mod.id}')" class="btn-secondary py-2 px-4 text-xs"><i class="fas fa-times"></i></button>
          </div>
        </div>
      </div>
    </div>
  `).join('');
}

window.openCourse = function(id) {
  currentCourseId = id;
  const c = dbCourses.find(c => c.id === id);
  if (!c) return;

  document.getElementById('course-list-view').classList.add('hidden');
  document.getElementById('course-detail-view').classList.remove('hidden');

  const anns = (c.announcements || []).slice().sort((a,b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.createdAt - a.createdAt);

  document.getElementById('course-detail-content').innerHTML = `
    <div class="flex gap-2 mb-4">
      <span class="tag" style="background:var(--accent-glow);color:var(--accent-light);">${c.category}</span>
      <span class="tag" style="background:var(--sage-glow);color:var(--sage);">${c.modality}</span>
    </div>
    <h2 class="font-display text-4xl font-bold mb-2">${c.title}</h2>
    <p class="text-[var(--fg-muted)] mb-6">${c.desc}</p>

    <!-- Foto de capa do curso -->
    <div class="bg-[var(--card)] p-5 rounded-2xl border border-[var(--border)] mb-6">
      <h4 class="font-display text-lg font-bold mb-3"><i class="fas fa-image mr-2 text-[var(--accent)]"></i>Foto de Capa</h4>
      <p class="text-xs text-[var(--fg-muted)] mb-3">Aparece no card do curso, no modal de detalhes e pode entrar no slideshow da página inicial.</p>
      <div class="flex gap-2">
        <input type="url" id="course-cover-edit" class="input-field text-sm py-2 flex-1" placeholder="https://exemplo.com/foto.jpg" value="${c.coverImage || ''}"/>
        <button onclick="saveCourseCover(${c.id})" class="btn-primary py-2 px-4 text-sm flex-shrink-0"><i class="fas fa-save mr-1"></i>Salvar</button>
      </div>
      ${c.coverImage ? `<img src="${c.coverImage}" class="cover-preview" alt="Capa atual"/>` : ''}
    </div>

    <!-- Abas de navegação do curso -->
    <div class="course-tabs mb-8">
      <button class="course-tab active" onclick="switchCourseTab('materiais', this)"><i class="fas fa-layer-group mr-2"></i>Módulos</button>
      <button class="course-tab" onclick="switchCourseTab('comunicados', this)"><i class="fas fa-bullhorn mr-2"></i>Comunicados <span class="tab-badge">${anns.length}</span></button>
      <button class="course-tab" onclick="switchCourseTab('alunos', this)"><i class="fas fa-users mr-2"></i>Alunos</button>
      <button class="course-tab" onclick="switchCourseTab('comentarios', this)"><i class="fas fa-comments mr-2"></i>Comentários</button>
    </div>

    <!-- ABA: MÓDULOS / MATERIAIS -->
    <div id="tab-materiais">
      <!-- Criar novo módulo -->
      <div class="bg-[var(--card)] p-5 rounded-2xl border border-[var(--border)] mb-6">
        <h4 class="font-display text-lg font-bold mb-3">Novo Módulo</h4>
        <div class="flex gap-2">
          <input type="text" id="new-module-title" class="input-field text-sm py-2 flex-1" placeholder="Ex: Módulo 1 — Fundamentos de Voz"/>
          <button onclick="createModule()" class="btn-primary py-2 px-4 text-sm flex-shrink-0"><i class="fas fa-plus mr-1"></i>Criar</button>
        </div>
      </div>

      <!-- Lista de módulos -->
      <div id="modules-list">
        ${renderModulesHTML(c)}
      </div>
    </div>

    <!-- ABA: COMUNICADOS -->
    <div id="tab-comunicados" class="hidden">
      <div class="bg-[var(--card)] p-6 rounded-2xl border border-[var(--border)] mb-6">
        <h4 class="font-display text-xl font-bold mb-4">Novo Comunicado</h4>
        <form onsubmit="addAnnouncement(event)" class="space-y-3">
          <div>
            <label class="text-xs text-[var(--fg-muted)] block mb-1">Título</label>
            <input type="text" id="ann-title" class="input-field" placeholder="Ex: Aviso sobre a próxima aula" required/>
          </div>
          <div>
            <label class="text-xs text-[var(--fg-muted)] block mb-1">Texto do comunicado</label>
            <textarea id="ann-body" class="input-field" rows="4" placeholder="Escreva aqui o comunicado completo para os alunos deste curso..." required></textarea>
          </div>
          <label class="flex items-center gap-3 cursor-pointer">
            <input type="checkbox" id="ann-pin" class="w-4 h-4 accent-[var(--accent)]"/>
            <span class="text-sm text-[var(--fg-soft)]"><i class="fas fa-thumbtack mr-1 text-[var(--gold)]"></i> Fixar este comunicado</span>
          </label>
          <button type="submit" class="btn-primary w-full py-3 text-sm"><i class="fas fa-bullhorn mr-2"></i>Publicar Comunicado</button>
        </form>
      </div>

      <div>
        <h4 class="font-display text-xl font-bold mb-4">Comunicados Publicados</h4>
        ${anns.length === 0 ? '<p class="text-sm text-[var(--fg-muted)] py-4">Nenhum comunicado publicado ainda.</p>' : anns.map(a => `
          <div class="announcement-item ${a.pinned ? 'pinned' : ''}">
            <div class="flex justify-between items-start gap-4">
              <div class="flex items-start gap-3 flex-1 min-w-0">
                ${a.pinned ? '<i class="fas fa-thumbtack text-[var(--gold)] mt-1 flex-shrink-0"></i>' : '<i class="fas fa-bullhorn text-[var(--accent)] mt-1 flex-shrink-0"></i>'}
                <div class="min-w-0">
                  <p class="font-semibold">${a.title}</p>
                  <p class="text-xs text-[var(--fg-muted)] mt-0.5">${new Date(a.createdAt).toLocaleDateString('pt-BR', {day:'2-digit', month:'long', year:'numeric'})}</p>
                  <p class="text-sm text-[var(--fg-soft)] mt-2 whitespace-pre-wrap">${a.body}</p>
                </div>
              </div>
              <div class="flex gap-1 flex-shrink-0">
                <button onclick="togglePinAnnouncement(${a.id})" class="p-2 rounded-lg text-xs transition-colors ${a.pinned ? 'text-[var(--gold)] bg-[rgba(217,164,65,0.1)]' : 'text-[var(--fg-muted)] hover:text-[var(--gold)] hover:bg-[rgba(217,164,65,0.1)]'}" title="${a.pinned ? 'Desafixar' : 'Fixar'}">
                  <i class="fas fa-thumbtack"></i>
                </button>
                <button onclick="deleteAnnouncement(${a.id})" class="p-2 rounded-lg text-[var(--danger)] text-xs hover:bg-[var(--danger-glow)] transition-colors" title="Excluir">
                  <i class="fas fa-trash"></i>
                </button>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    </div>

    <!-- ABA: ALUNOS DO CURSO -->
    <div id="tab-alunos" class="hidden">
      <h4 class="font-display text-xl font-bold mb-4">Lista de Chamada — ${c.title}</h4>
      ${(c.students || []).length === 0 ? '<p class="text-sm text-[var(--fg-muted)] py-4">Nenhum aluno inscrito neste curso ainda.</p>' : (c.students || []).map(s => `
        <div class="student-row">
          <div>
            <p class="font-semibold flex items-center gap-2 flex-wrap">
              ${s.name}
              <span class="tag" style="background:var(--sage-glow);color:var(--sage);">Mat. ${s.matricula || '—'}</span>
              ${s.banned ? '<span class="badge-banned">Banido</span>' : (s.present ? '<span class="badge-present">Presente</span>' : '')}
            </p>
            <p class="text-xs text-[var(--fg-muted)]">${s.email}</p>
          </div>
          <div class="flex gap-2 flex-wrap justify-end">
            <button onclick="openChat('${s.email}', '${s.name}')" class="btn-secondary py-1 px-3 text-xs" title="Mensagem privada"><i class="fas fa-comment mr-1"></i>Mensagem</button>
            <button onclick="togglePresence(${s.id})" class="btn-secondary py-1 px-3 text-xs">${s.present ? 'Remover Presença' : 'Marcar Presente'}</button>
            <button onclick="toggleBan(${s.id})" class="btn-danger py-1 px-3 text-xs">${s.banned ? 'Reativar' : 'Banir'}</button>
          </div>
        </div>
      `).join('')}
    </div>

    <!-- ABA: COMENTÁRIOS -->
    <div id="tab-comentarios" class="hidden">
      <h4 class="font-display text-xl font-bold mb-4">Comentários dos Alunos</h4>
      ${(c.comments || []).length === 0 ? '<p class="text-sm text-[var(--fg-muted)] py-4">Nenhum comentário ainda.</p>' : (c.comments || []).map(cm => `
        <div class="comment-item flex-col items-start mb-3">
          <div class="flex w-full justify-between mb-1">
            <p class="font-semibold text-sm">${cm.name}</p>
          </div>
          <p class="text-sm text-[var(--fg-soft)] mb-2">${cm.text}</p>
          ${cm.reply ? `
            <div class="bg-[var(--bg-warm)] p-3 rounded-lg w-full mt-2 border-l-2 border-[var(--accent)]">
              <p class="text-xs text-[var(--accent-light)] font-semibold mb-1">Professor:</p>
              <p class="text-sm text-[var(--fg-soft)]">${cm.reply}</p>
            </div>
          ` : `
            <form onsubmit="replyComment(event, ${cm.id})" class="w-full flex gap-2 mt-2">
              <input type="text" class="input-field text-sm py-1" placeholder="Responder comentário..." required/>
              <button class="btn-primary py-1 px-3 text-xs">Enviar</button>
            </form>
          `}
        </div>
      `).join('')}
    </div>
  `;
};

// ===== MÓDULOS =====
window.createModule = async function() {
  const input = document.getElementById('new-module-title');
  const title = input.value.trim();
  if (!title) { showToast('Digite um título para o módulo.'); return; }

  const c = dbCourses.find(c => c.id === currentCourseId);
  const newModule = { id: Date.now(), title, submodules: [] };
  c.modules = [...(c.modules || []), newModule];
  await updateDoc(doc(db, "courses", c.firestoreId), { modules: c.modules });

  input.value = '';
  document.getElementById('modules-list').innerHTML = renderModulesHTML(c);
  showToast('Módulo criado!');
};

window.deleteModule = async function(moduleId) {
  const c = dbCourses.find(c => c.id === currentCourseId);
  c.modules = (c.modules || []).filter(m => String(m.id) !== String(moduleId));
  await updateDoc(doc(db, "courses", c.firestoreId), { modules: c.modules });
  document.getElementById('modules-list').innerHTML = renderModulesHTML(c);
  showToast('Módulo removido.');
};

window.toggleModule = function(moduleId) {
  const content = document.getElementById(`modcontent-${moduleId}`);
  const chev = document.getElementById(`chev-${moduleId}`);
  if (content.classList.contains('collapsed')) {
    content.classList.remove('collapsed');
    chev.style.transform = 'rotate(0deg)';
  } else {
    content.classList.add('collapsed');
    chev.style.transform = 'rotate(-90deg)';
  }
};

window.openAddSubmodule = function(moduleId) {
  const form = document.getElementById(`subform-${moduleId}`);
  if (form) form.classList.toggle('hidden');
};

window.cancelSubmodule = function(moduleId) {
  const form = document.getElementById(`subform-${moduleId}`);
  if (form) form.classList.add('hidden');
};

window.updateSubPlaceholder = function(moduleId, select) {
  const isVideo = select.value === 'video';
  const linkInput = document.getElementById(`sub-link-${moduleId}`);
  const label = document.getElementById(`sub-linklabel-${moduleId}`);
  if (isVideo) {
    linkInput.placeholder = 'https://youtube.com/watch?v=...';
    label.textContent = 'Link do YouTube';
  } else {
    linkInput.placeholder = 'https://drive.google.com/file/d/...';
    label.textContent = 'Link do Google Drive (PDF)';
  }
};

window.saveSubmodule = async function(moduleId) {
  const title = document.getElementById(`sub-title-${moduleId}`).value.trim();
  const rawLink = document.getElementById(`sub-link-${moduleId}`).value.trim();
  const type = document.getElementById(`sub-type-${moduleId}`).value;

  if (!title || !rawLink) { showToast('Preencha título e link.'); return; }

  const c = dbCourses.find(c => c.id === currentCourseId);
  const mod = (c.modules || []).find(m => String(m.id) === String(moduleId));
  if (!mod) return;

  const sub = {
    id: Date.now(),
    type,
    title,
    link: type === 'video' ? normalizeYouTubeUrl(rawLink) : normalizeGoogleDriveUrl(rawLink)
  };
  mod.submodules = [...(mod.submodules || []), sub];
  await updateDoc(doc(db, "courses", c.firestoreId), { modules: c.modules });

  document.getElementById('modules-list').innerHTML = renderModulesHTML(c);
  showToast('Material adicionado!');
};

window.deleteSubmodule = async function(moduleId, subId) {
  const c = dbCourses.find(c => c.id === currentCourseId);
  const mod = (c.modules || []).find(m => String(m.id) === String(moduleId));
  if (!mod) return;
  mod.submodules = (mod.submodules || []).filter(s => s.id !== subId);
  await updateDoc(doc(db, "courses", c.firestoreId), { modules: c.modules });
  document.getElementById('modules-list').innerHTML = renderModulesHTML(c);
  showToast('Material removido.');
};

// ===== ALUNOS DO CURSO =====
window.togglePresence = async function(studentId) {
  const c = dbCourses.find(c => c.id === currentCourseId);
  const s = (c.students || []).find(s => s.id === studentId);
  s.present = !s.present;
  await updateDoc(doc(db, "courses", c.firestoreId), { students: c.students });
  openCourse(currentCourseId);
  showToast(s.present ? 'Presença registrada!' : 'Presença removida.');
};

window.toggleBan = async function(studentId) {
  const c = dbCourses.find(c => c.id === currentCourseId);
  const s = (c.students || []).find(s => s.id === studentId);
  s.banned = !s.banned;
  await updateDoc(doc(db, "courses", c.firestoreId), { students: c.students });
  openCourse(currentCourseId);
  showToast(s.banned ? 'Aluno banido do curso.' : 'Aluno reativado.');
};

window.replyComment = async function(e, commentId) {
  e.preventDefault();
  const c = dbCourses.find(c => c.id === currentCourseId);
  const cm = (c.comments || []).find(cm => cm.id === commentId);
  cm.reply = e.target.querySelector('input').value;
  await updateDoc(doc(db, "courses", c.firestoreId), { comments: c.comments });
  openCourse(currentCourseId);
  showToast('Comentário respondido!');
};

// ===== TABS DO CURSO =====
window.switchCourseTab = function(tab, btn) {
  ['materiais','comunicados','alunos','comentarios'].forEach(t => {
    const el = document.getElementById('tab-' + t);
    if (el) el.classList.toggle('hidden', t !== tab);
  });
  document.querySelectorAll('.course-tab').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
};

// ===== COMUNICADOS =====
window.addAnnouncement = async function(e) {
  e.preventDefault();
  const c = dbCourses.find(c => c.id === currentCourseId);
  const ann = {
    id: Date.now(),
    title: document.getElementById('ann-title').value.trim(),
    body: document.getElementById('ann-body').value.trim(),
    pinned: document.getElementById('ann-pin').checked,
    createdAt: Date.now()
  };
  c.announcements = [...(c.announcements || []), ann];
  await updateDoc(doc(db, "courses", c.firestoreId), { announcements: c.announcements });
  openCourse(currentCourseId);
  switchCourseTab('comunicados', null);
  document.querySelectorAll('.course-tab').forEach(b => {
    if (b.textContent.includes('Comunicados')) b.classList.add('active');
    else b.classList.remove('active');
  });
  showToast('Comunicado publicado!');
};

window.deleteAnnouncement = async function(annId) {
  const c = dbCourses.find(c => c.id === currentCourseId);
  c.announcements = (c.announcements || []).filter(a => a.id !== annId);
  await updateDoc(doc(db, "courses", c.firestoreId), { announcements: c.announcements });
  openCourse(currentCourseId);
  switchCourseTab('comunicados', null);
  document.querySelectorAll('.course-tab').forEach(b => {
    if (b.textContent.includes('Comunicados')) b.classList.add('active');
    else b.classList.remove('active');
  });
};

window.togglePinAnnouncement = async function(annId) {
  const c = dbCourses.find(c => c.id === currentCourseId);
  const a = (c.announcements || []).find(a => a.id === annId);
  if (!a) return;
  a.pinned = !a.pinned;
  await updateDoc(doc(db, "courses", c.firestoreId), { announcements: c.announcements });
  openCourse(currentCourseId);
  switchCourseTab('comunicados', null);
  document.querySelectorAll('.course-tab').forEach(b => {
    if (b.textContent.includes('Comunicados')) b.classList.add('active');
    else b.classList.remove('active');
  });
  showToast(a.pinned ? 'Comunicado fixado!' : 'Comunicado desfixado.');
};

// ===== SEÇÃO: ALUNOS INSCRITOS (GLOBAL) =====
function renderAllStudents() {
  // Monta mapa de aluno -> cursos (chave: matrícula, com fallback para e-mail em dados legados)
  const studentMap = {};
  dbCourses.forEach(c => {
    (c.students || []).forEach(s => {
      const key = s.matricula || s.email;
      if (!studentMap[key]) {
        studentMap[key] = { name: s.name, email: s.email, matricula: s.matricula || '—', courses: [], banned: false };
      }
      studentMap[key].courses.push({ courseTitle: c.title, courseId: c.id, banned: s.banned, present: s.present });
      if (s.banned) studentMap[key].banned = true;
    });
  });

  window.__allStudentsCache = Object.values(studentMap);
  const searchInput = document.getElementById('student-search');
  if (searchInput) searchInput.value = '';
  renderAllStudentsList(window.__allStudentsCache);
}

function renderAllStudentsList(students) {
  const container = document.getElementById('all-students-container');

  if (students.length === 0) {
    container.innerHTML = `<p class="text-[var(--fg-muted)] text-center py-16">Nenhum aluno encontrado.</p>`;
    return;
  }

  container.innerHTML = students.map(s => `
    <div class="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 mb-4 flex items-center justify-between gap-4 flex-wrap">
      <div class="flex items-center gap-4 min-w-0">
        <div class="w-10 h-10 rounded-full bg-gradient-to-br from-[var(--sage)] to-[#3D8A70] flex items-center justify-center text-sm font-bold text-[var(--cream)] flex-shrink-0">
          ${s.name.charAt(0).toUpperCase()}
        </div>
        <div class="min-w-0">
          <p class="font-semibold flex items-center gap-2 flex-wrap">
            ${s.name}
            <span class="tag" style="background:var(--sage-glow);color:var(--sage);">Mat. ${s.matricula}</span>
            ${s.banned ? '<span class="badge-banned">Tem curso banido</span>' : ''}
          </p>
          <p class="text-xs text-[var(--fg-muted)] mb-1">${s.email}</p>
          <div class="flex flex-wrap gap-1 mt-1">
            ${s.courses.map(course => `
              <span class="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-md ${course.banned ? 'bg-[var(--danger-glow)] text-[var(--danger)]' : 'bg-[var(--bg)] border border-[var(--border)] text-[var(--fg-muted)]'}">
                <i class="fas fa-book text-[0.6rem]"></i> ${course.courseTitle}${course.banned ? ' (banido)' : ''}
              </span>
            `).join('')}
          </div>
        </div>
      </div>
      <div class="flex gap-2 flex-shrink-0">
        <button onclick="openStudentProfile('${s.matricula}')" class="btn-secondary py-2 px-4 text-sm" title="Ver perfil completo">
          <i class="fas fa-id-card mr-2"></i>Perfil
        </button>
        <button onclick="openChat('${s.email}', '${s.name}')" class="btn-primary py-2 px-4 text-sm">
          <i class="fas fa-comment mr-2"></i>Mensagem
        </button>
      </div>
    </div>
  `).join('');
}

window.filterAllStudents = function() {
  const term = document.getElementById('student-search').value.trim().toLowerCase();
  const source = window.__allStudentsCache || [];
  const filtered = term === '' ? source : source.filter(s =>
    s.name.toLowerCase().includes(term) || String(s.matricula).toLowerCase().includes(term)
  );
  renderAllStudentsList(filtered);
};

let currentProfileMatricula = null;
let currentProfileDetails = null;
let currentProfileSummary = null;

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

window.openStudentProfile = async function(matricula) {
  const s = (window.__allStudentsCache || []).find(s => String(s.matricula) === String(matricula));
  if (!s) return;

  currentProfileMatricula = matricula;
  currentProfileSummary = s;

  let details = null;
  try {
    const snap = await getDoc(doc(db, 'students', String(matricula)));
    if (snap.exists()) details = snap.data();
  } catch (err) {
    console.error(err);
  }
  currentProfileDetails = details;
  currentDiaryEntries = (details && details.diary) || [];

  document.getElementById('profile-name').textContent = s.name;
  document.getElementById('profile-matricula').textContent = `Matrícula ${s.matricula}`;
  renderProfileView();
  switchProfileTab('perfil');
  renderDiaryList();

  document.getElementById('profile-chat-btn').onclick = () => { closeStudentProfile(); openChat(s.email, s.name); };
  document.getElementById('studentProfileModal').classList.add('active');
};

// ===== DIÁRIO DO ALUNO (anotações do professor) =====
let currentDiaryEntries = [];

window.switchProfileTab = function(tab) {
  document.getElementById('profile-tab-perfil').classList.toggle('hidden', tab !== 'perfil');
  document.getElementById('profile-tab-diario').classList.toggle('hidden', tab !== 'diario');
  document.getElementById('profile-tab-perfil-btn').classList.toggle('active', tab === 'perfil');
  document.getElementById('profile-tab-diario-btn').classList.toggle('active', tab === 'diario');
  if (tab === 'diario') hideDiaryForm();
};

function renderDiaryList() {
  const container = document.getElementById('diary-entries-container');
  if (!container) return;

  const entries = [...currentDiaryEntries].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));

  if (entries.length === 0) {
    container.innerHTML = `<p class="text-sm text-[var(--fg-muted)] text-center py-8">Nenhuma anotação registrada ainda.</p>`;
    return;
  }

  container.innerHTML = entries.map(e => `
    <div class="bg-[var(--bg)] border border-[var(--border)] rounded-2xl p-4">
      <div class="flex justify-between items-start gap-2 mb-2">
        <div>
          <p class="text-xs text-[var(--fg-muted)]">${e.date ? formatDiaryDate(e.date) : 'Sem data'}</p>
          <p class="font-semibold text-sm">${e.lesson || 'Anotação'}</p>
        </div>
        <span class="tag" style="font-size:11px; ${e.visible ? 'background:var(--sage-glow);color:var(--sage);' : 'background:var(--danger-glow);color:var(--danger);'}">
          <i class="fas ${e.visible ? 'fa-eye' : 'fa-eye-slash'} mr-1"></i>${e.visible ? 'Visível ao aluno' : 'Privado'}
        </span>
      </div>
      ${e.content ? `<p class="text-xs text-[var(--fg-muted)] mb-1"><strong>Conteúdo:</strong> ${e.content}</p>` : ''}
      ${e.aspects ? `<p class="text-xs text-[var(--fg-muted)] mb-1"><strong>Aspectos notados:</strong> ${e.aspects}</p>` : ''}
      ${e.notes ? `<p class="text-xs text-[var(--fg-muted)]"><strong>Observações:</strong> ${e.notes}</p>` : ''}
      <div class="flex gap-3 mt-3">
        <button onclick="editDiaryEntry('${e.id}')" class="text-xs text-[var(--accent-light)] hover:underline"><i class="fas fa-pen mr-1"></i>Editar</button>
        <button onclick="deleteDiaryEntry('${e.id}')" class="text-xs text-[var(--danger)] hover:underline"><i class="fas fa-trash mr-1"></i>Excluir</button>
      </div>
    </div>
  `).join('');
}

function formatDiaryDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

window.showDiaryForm = function() {
  document.getElementById('diary-list-view').classList.add('hidden');
  document.getElementById('diary-form-view').classList.remove('hidden');
  document.getElementById('diaryFormError').classList.add('hidden');
  document.getElementById('diary-edit-id').value = '';
  document.getElementById('diary-date').value = new Date().toISOString().slice(0, 10);
  document.getElementById('diary-lesson').value = '';
  document.getElementById('diary-content').value = '';
  document.getElementById('diary-aspects').value = '';
  document.getElementById('diary-notes').value = '';
  document.getElementById('diary-visible').checked = false;
};

window.hideDiaryForm = function() {
  document.getElementById('diary-form-view').classList.add('hidden');
  document.getElementById('diary-list-view').classList.remove('hidden');
};

window.editDiaryEntry = function(id) {
  const e = currentDiaryEntries.find(e => e.id === id);
  if (!e) return;
  document.getElementById('diary-list-view').classList.add('hidden');
  document.getElementById('diary-form-view').classList.remove('hidden');
  document.getElementById('diaryFormError').classList.add('hidden');
  document.getElementById('diary-edit-id').value = e.id;
  document.getElementById('diary-date').value = e.date || '';
  document.getElementById('diary-lesson').value = e.lesson || '';
  document.getElementById('diary-content').value = e.content || '';
  document.getElementById('diary-aspects').value = e.aspects || '';
  document.getElementById('diary-notes').value = e.notes || '';
  document.getElementById('diary-visible').checked = !!e.visible;
};

window.saveDiaryEntry = async function() {
  const errorEl = document.getElementById('diaryFormError');
  errorEl.classList.add('hidden');

  const lesson = document.getElementById('diary-lesson').value.trim();
  const date = document.getElementById('diary-date').value;
  if (!lesson) {
    errorEl.textContent = 'Preencha ao menos o campo "Aula / Tópico".';
    errorEl.classList.remove('hidden');
    return;
  }

  const editId = document.getElementById('diary-edit-id').value;
  const entry = {
    id: editId || String(Date.now()),
    date,
    lesson,
    content: document.getElementById('diary-content').value.trim(),
    aspects: document.getElementById('diary-aspects').value.trim(),
    notes: document.getElementById('diary-notes').value.trim(),
    visible: document.getElementById('diary-visible').checked,
    createdAt: editId ? (currentDiaryEntries.find(e => e.id === editId)?.createdAt || Date.now()) : Date.now()
  };

  if (editId) {
    const idx = currentDiaryEntries.findIndex(e => e.id === editId);
    if (idx > -1) currentDiaryEntries[idx] = entry;
  } else {
    currentDiaryEntries.push(entry);
  }

  try {
    await setDoc(doc(db, 'students', String(currentProfileMatricula)), { diary: currentDiaryEntries }, { merge: true });
    currentProfileDetails = { ...(currentProfileDetails || {}), diary: currentDiaryEntries };
    showToast('Anotação salva no diário!');
    hideDiaryForm();
    renderDiaryList();
  } catch (err) {
    console.error(err);
    errorEl.textContent = 'Erro ao salvar. Tente novamente.';
    errorEl.classList.remove('hidden');
  }
};

window.deleteDiaryEntry = async function(id) {
  if (!confirm('Excluir esta anotação do diário?')) return;
  currentDiaryEntries = currentDiaryEntries.filter(e => e.id !== id);
  try {
    await setDoc(doc(db, 'students', String(currentProfileMatricula)), { diary: currentDiaryEntries }, { merge: true });
    currentProfileDetails = { ...(currentProfileDetails || {}), diary: currentDiaryEntries };
    showToast('Anotação excluída.');
    renderDiaryList();
  } catch (err) {
    console.error(err);
    showToast('Erro ao excluir a anotação.');
  }
};

window.renderProfileView = function renderProfileView() {
  const details = currentProfileDetails;
  const s = currentProfileSummary;

  document.getElementById('profile-body').innerHTML = details ? `
    <div class="grid grid-cols-2 gap-3">
      <p><span class="text-[var(--fg-muted)] block text-xs uppercase tracking-wider mb-1">E-mail</span>${details.email || '—'}</p>
      <p><span class="text-[var(--fg-muted)] block text-xs uppercase tracking-wider mb-1">Telefone</span>${details.phone || '—'}</p>
      <p><span class="text-[var(--fg-muted)] block text-xs uppercase tracking-wider mb-1">CPF</span>${details.cpf ? details.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : '—'}</p>
      <p><span class="text-[var(--fg-muted)] block text-xs uppercase tracking-wider mb-1">CEP</span>${details.cep || '—'}</p>
      <p class="col-span-2"><span class="text-[var(--fg-muted)] block text-xs uppercase tracking-wider mb-1">Endereço</span>${details.address || '—'}</p>
    </div>
    <div class="pt-3 border-t border-[var(--border)] mt-3">
      <p class="font-semibold text-xs uppercase tracking-wider text-[var(--fg-muted)] mb-2">Bio</p>
      <p class="text-sm text-[var(--fg-soft)] whitespace-pre-wrap">${details.bio ? details.bio : 'Nenhuma bio cadastrada.'}</p>
    </div>
    <div class="pt-3 border-t border-[var(--border)] mt-3">
      <p class="font-semibold text-xs uppercase tracking-wider text-[var(--fg-muted)] mb-2">Cursos</p>
      <div class="flex flex-wrap gap-1">
        ${s.courses.map(c => `<span class="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-md ${c.banned ? 'bg-[var(--danger-glow)] text-[var(--danger)]' : 'bg-[var(--bg)] border border-[var(--border)] text-[var(--fg-muted)]'}"><i class="fas fa-book text-[0.6rem]"></i> ${c.courseTitle}${c.banned ? ' (banido)' : ''}</span>`).join('')}
      </div>
    </div>
    <button onclick="enableProfileEdit()" class="btn-secondary w-full mt-4 text-sm py-2"><i class="fas fa-pen mr-2"></i>Editar Dados do Aluno</button>
  ` : '<p class="text-[var(--fg-muted)]">Dados detalhados não encontrados (aluno cadastrado por método legado, sem conta na plataforma).</p>';
};

window.enableProfileEdit = function() {
  const d = currentProfileDetails || {};
  document.getElementById('profile-body').innerHTML = `
    <div class="grid grid-cols-2 gap-3">
      <div>
        <label class="text-xs text-[var(--fg-muted)] uppercase tracking-wider block mb-1">Nome</label>
        <input class="input-field" id="edit-firstname" value="${d.firstName || ''}"/>
      </div>
      <div>
        <label class="text-xs text-[var(--fg-muted)] uppercase tracking-wider block mb-1">Sobrenome</label>
        <input class="input-field" id="edit-lastname" value="${d.lastName || ''}"/>
      </div>
      <div class="col-span-2">
        <label class="text-xs text-[var(--fg-muted)] uppercase tracking-wider block mb-1">E-mail</label>
        <input type="email" class="input-field" id="edit-email" value="${d.email || ''}"/>
      </div>
      <div>
        <label class="text-xs text-[var(--fg-muted)] uppercase tracking-wider block mb-1">Telefone</label>
        <input class="input-field" id="edit-phone" value="${d.phone || ''}" maxlength="15" oninput="maskPhone(this)"/>
      </div>
      <div>
        <label class="text-xs text-[var(--fg-muted)] uppercase tracking-wider block mb-1">CPF</label>
        <input class="input-field" id="edit-cpf" value="${d.cpf ? d.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : ''}" maxlength="14" oninput="maskCPF(this)"/>
      </div>
      <div>
        <label class="text-xs text-[var(--fg-muted)] uppercase tracking-wider block mb-1">CEP</label>
        <input class="input-field" id="edit-cep" value="${d.cep || ''}" maxlength="9" oninput="maskCEP(this)"/>
      </div>
      <div class="col-span-2">
        <label class="text-xs text-[var(--fg-muted)] uppercase tracking-wider block mb-1">Endereço</label>
        <input class="input-field" id="edit-address" value="${d.address || ''}"/>
      </div>
      <div class="col-span-2">
        <label class="text-xs text-[var(--fg-muted)] uppercase tracking-wider block mb-1">Bio</label>
        <textarea class="input-field" id="edit-bio" rows="3" placeholder="Bio do aluno...">${d.bio || ''}</textarea>
      </div>
    </div>
    <p id="profileEditError" class="text-sm text-[var(--danger)] hidden mt-3"></p>
    <div class="flex gap-2 mt-4">
      <button onclick="saveProfileEdit()" class="btn-primary flex-1 text-sm py-2">Salvar</button>
      <button onclick="renderProfileView()" class="btn-secondary flex-1 text-sm py-2">Cancelar</button>
    </div>
  `;
};

window.saveProfileEdit = async function() {
  const errorEl = document.getElementById('profileEditError');
  errorEl.classList.add('hidden');

  const firstName = document.getElementById('edit-firstname').value.trim();
  const lastName = document.getElementById('edit-lastname').value.trim();
  const email = document.getElementById('edit-email').value.trim().toLowerCase();
  const phone = document.getElementById('edit-phone').value.trim();
  const cpf = document.getElementById('edit-cpf').value.replace(/\D/g, '');
  const cep = document.getElementById('edit-cep').value.trim();
  const address = document.getElementById('edit-address').value.trim();
  const bio = document.getElementById('edit-bio').value.trim();

  if (!firstName || !lastName || !email) {
    errorEl.textContent = 'Preencha ao menos nome, sobrenome e e-mail.';
    errorEl.classList.remove('hidden');
    return;
  }

  const updated = { firstName, lastName, email, phone, cpf, cep, address, bio };

  try {
    await updateDoc(doc(db, 'students', String(currentProfileMatricula)), updated);

    // Sincroniza nome/e-mail nos registros embutidos em cada curso
    const name = `${firstName} ${lastName}`;
    for (const c of dbCourses) {
      const idx = (c.students || []).findIndex(st => String(st.matricula) === String(currentProfileMatricula));
      if (idx !== -1 && (c.students[idx].name !== name || c.students[idx].email !== email)) {
        c.students[idx].name = name;
        c.students[idx].email = email;
        await updateDoc(doc(db, 'courses', c.firestoreId), { students: c.students });
      }
    }

    currentProfileDetails = { ...currentProfileDetails, ...updated };
    showToast('Dados do aluno atualizados!');
    renderAllStudents();
    openStudentProfile(currentProfileMatricula);
  } catch (err) {
    console.error(err);
    errorEl.textContent = 'Erro ao salvar as alterações. Tente novamente.';
    errorEl.classList.remove('hidden');
  }
};

window.closeStudentProfile = function() {
  document.getElementById('studentProfileModal').classList.remove('active');
};

// ===== 3. SOLICITAÇÕES =====
function renderRequests() {
  const container = document.getElementById('requests-container');
  if (dbRequests.length === 0) {
    container.innerHTML = `<p class="text-[var(--fg-muted)] text-center py-10">Nenhuma solicitação recebida.</p>`;
    return;
  }
  container.innerHTML = dbRequests.map(r => `
    <div class="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 mb-4">
      <div class="flex justify-between items-start mb-4">
        <div>
          <h3 class="font-display text-xl font-bold">${r.name}</h3>
          <p class="text-sm text-[var(--fg-muted)]">${r.course}</p>
        </div>
        <span class="status-badge ${r.status === 'Pendente' ? 'status-pendente' : 'status-confirmado'}">${r.status}</span>
      </div>
      ${r.message ? `<p class="text-sm bg-[var(--bg)] p-4 rounded-xl mb-4 italic">"${r.message}"</p>` : ''}

      <!-- Gestão da aula online (Google Meet + material para download) -->
      <div class="bg-[var(--bg)] border border-[var(--border)] rounded-xl p-4 mb-4">
        <p class="text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)] mb-3">
          <i class="fas fa-video mr-1"></i>Aula Experimental Online
        </p>
        <div class="grid sm:grid-cols-2 gap-3 mb-3">
          <div>
            <label class="text-xs text-[var(--fg-muted)] block mb-1">Link do Google Meet</label>
            <input type="url" id="req-meet-${r.firestoreId}" class="input-field text-sm py-2" placeholder="https://meet.google.com/xxx-xxxx-xxx" value="${r.meetLink || ''}"/>
          </div>
          <div>
            <label class="text-xs text-[var(--fg-muted)] block mb-1">Material para Download</label>
            <input type="url" id="req-material-${r.firestoreId}" class="input-field text-sm py-2" placeholder="Link do arquivo (Drive, PDF, etc.)" value="${r.materialUrl || ''}"/>
          </div>
        </div>
        <div class="flex gap-2 flex-wrap">
          <button onclick="saveRequestMeet('${r.firestoreId}')" class="btn-primary py-2 px-4 text-xs"><i class="fas fa-save mr-1"></i>Salvar Aula Online</button>
          ${r.meetLink ? `<a href="${r.meetLink}" target="_blank" rel="noopener noreferrer" class="btn-sage py-2 px-4 text-xs inline-flex items-center"><i class="fas fa-video mr-1"></i>Entrar no Meet</a>` : ''}
          ${r.materialUrl ? `<a href="${r.materialUrl}" target="_blank" rel="noopener noreferrer" class="btn-secondary py-2 px-4 text-xs inline-flex items-center"><i class="fas fa-download mr-1"></i>Ver Material</a>` : ''}
        </div>
      </div>

      <div class="flex gap-2 flex-wrap">
        <button onclick="openChat('${r.email}', '${r.name}')" class="btn-secondary py-2 px-4 text-xs">
          <i class="fas fa-comment mr-1"></i>Mensagem Privada
        </button>
        ${r.status === 'Pendente' ? `<button onclick="updateRequestStatus('${r.firestoreId}')" class="btn-sage py-2 px-4 text-xs"><i class="fas fa-check mr-1"></i>Confirmar</button>` : ''}
        <button onclick="deleteRequest('${r.firestoreId}')" class="btn-danger py-2 px-4 text-xs"><i class="fas fa-trash"></i></button>
      </div>
    </div>
  `).join('');
}

window.saveRequestMeet = async function(firestoreId) {
  const meetLink = document.getElementById(`req-meet-${firestoreId}`).value.trim();
  const materialUrl = document.getElementById(`req-material-${firestoreId}`).value.trim();

  await updateDoc(doc(db, "requests", firestoreId), { meetLink, materialUrl });
  const r = dbRequests.find(r => r.firestoreId === firestoreId);
  if (r) { r.meetLink = meetLink; r.materialUrl = materialUrl; }
  renderRequests();
  showToast('Dados da aula online salvos!');
};

window.updateRequestStatus = async function(firestoreId) {
  const r = dbRequests.find(r => r.firestoreId === firestoreId);
  r.status = 'Confirmado';
  await updateDoc(doc(db, "requests", firestoreId), { status: 'Confirmado' });
  renderRequests();
  updateOverview();
  showToast('Solicitação confirmada!');
};

window.deleteRequest = async function(firestoreId) {
  await deleteDoc(doc(db, "requests", firestoreId));
  dbRequests = dbRequests.filter(r => r.firestoreId !== firestoreId);
  renderRequests();
  updateOverview();
};

// ===== CHAT PRIVADO =====
window.openChat = async function(email, name) {
  currentChatId = email;
  document.getElementById('chat-title').textContent = name;
  document.getElementById('chat-subtitle').textContent = email;
  document.getElementById('chatModal').classList.add('active');
  await renderChatMessages();
};

window.closeChat = function() {
  document.getElementById('chatModal').classList.remove('active');
  currentChatId = null;
};

async function renderChatMessages() {
  const body = document.getElementById('chat-body');
  const chatDoc = await getDoc(doc(db, "chats", currentChatId));
  const messages = chatDoc.exists() ? (chatDoc.data().messages || []) : [];

  if (messages.length === 0) {
    body.innerHTML = `<p class="text-center text-[var(--fg-muted)] text-sm m-auto">Nenhuma mensagem ainda. Inicie a conversa.</p>`;
    return;
  }
  body.innerHTML = messages.map(m => `
    <div class="chat-bubble ${m.sender === 'prof' ? 'prof' : 'student'}">${m.text}</div>
  `).join('');
  body.scrollTop = body.scrollHeight;
}

window.sendChatMessage = async function(e) {
  e.preventDefault();
  const input = document.getElementById('chat-input');
  const text = input.value.trim();
  if (!text) return;

  const chatRef = doc(db, "chats", currentChatId);
  const chatDoc = await getDoc(chatRef);
  const messages = chatDoc.exists() ? (chatDoc.data().messages || []) : [];
  messages.push({ sender: 'prof', text, time: Date.now() });

  await setDoc(chatRef, { id: currentChatId, messages }, { merge: true });
  input.value = '';
  await renderChatMessages();
};

// ===== UTILS =====
function showToast(msg) {
  const toast = document.getElementById('toast');
  document.getElementById('toast-msg').textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3000);
}

// ===== PERFIL DO PROFESSOR (visualizar/editar) =====
window.openProfessorProfile = function() {
  renderProfessorProfileView();
  document.getElementById('professorProfileModal').classList.add('active');
};

window.closeProfessorProfile = function() {
  document.getElementById('professorProfileModal').classList.remove('active');
};

window.renderProfessorProfileView = function renderProfessorProfileView() {
  const p = professorProfile || {};
  document.getElementById('prof-profile-matricula').textContent = `Matrícula ${p.matricula || '—'}`;
  document.getElementById('professor-profile-body').innerHTML = `
    <div class="grid grid-cols-2 gap-3 mb-4">
      <p><span class="text-[var(--fg-muted)] block text-xs uppercase tracking-wider mb-1">Nome</span>${p.name || '—'}</p>
      <p><span class="text-[var(--fg-muted)] block text-xs uppercase tracking-wider mb-1">E-mail</span>${p.email || '—'}</p>
      <p><span class="text-[var(--fg-muted)] block text-xs uppercase tracking-wider mb-1">Telefone</span>${p.phone || '—'}</p>
      <p><span class="text-[var(--fg-muted)] block text-xs uppercase tracking-wider mb-1">Matrícula</span>${p.matricula || '—'}</p>
    </div>
    <div class="pt-3 border-t border-[var(--border)] mt-3 mb-4">
      <p class="font-semibold text-xs uppercase tracking-wider text-[var(--fg-muted)] mb-2">Bio</p>
      <p class="text-sm text-[var(--fg-soft)] whitespace-pre-wrap">${p.bio ? p.bio : 'Nenhuma bio cadastrada.'}</p>
    </div>
    <button onclick="enableProfessorEdit()" class="btn-primary w-full text-sm py-2"><i class="fas fa-pen mr-2"></i>Editar Meus Dados</button>
  `;
};

window.enableProfessorEdit = function() {
  const p = professorProfile || {};
  document.getElementById('professor-profile-body').innerHTML = `
    <div class="space-y-3 mb-4">
      <div>
        <label class="text-xs text-[var(--fg-muted)] uppercase tracking-wider block mb-1">Nome</label>
        <input class="input-field" id="prof-edit-name" value="${p.name || ''}"/>
      </div>
      <div>
        <label class="text-xs text-[var(--fg-muted)] uppercase tracking-wider block mb-1">Telefone</label>
        <input class="input-field" id="prof-edit-phone" value="${p.phone || ''}" maxlength="15" oninput="maskPhone(this)"/>
      </div>
      <div>
        <label class="text-xs text-[var(--fg-muted)] uppercase tracking-wider block mb-1">Bio</label>
        <textarea class="input-field" id="prof-edit-bio" rows="4" placeholder="Conte um pouco sobre você, sua trajetória e sua forma de ensinar...">${p.bio || ''}</textarea>
      </div>
    </div>
    <p class="text-xs text-[var(--fg-muted)] mb-3"><i class="fas fa-info-circle mr-1"></i>Sua matrícula (${p.matricula || '—'}) e seu e-mail de acesso não podem ser alterados por aqui.</p>
    <p id="professorEditError" class="text-sm text-[var(--danger)] hidden mb-3"></p>
    <div class="flex gap-2">
      <button onclick="saveProfessorProfile()" class="btn-primary flex-1 text-sm py-2">Salvar</button>
      <button onclick="renderProfessorProfileView()" class="btn-secondary flex-1 text-sm py-2">Cancelar</button>
    </div>
  `;
};

window.saveProfessorProfile = async function() {
  const errorEl = document.getElementById('professorEditError');
  errorEl.classList.add('hidden');

  const name = document.getElementById('prof-edit-name').value.trim();
  const phone = document.getElementById('prof-edit-phone').value.trim();
  const bio = document.getElementById('prof-edit-bio').value.trim();

  if (!name) {
    errorEl.textContent = 'Informe seu nome.';
    errorEl.classList.remove('hidden');
    return;
  }

  try {
    await updateDoc(doc(db, 'professors', auth.currentUser.uid), { name, phone, bio });
    professorProfile = { ...professorProfile, name, phone, bio };
    showToast('Perfil atualizado com sucesso!');
    updateProfessorHeaderName();
    renderProfessorProfileView();
  } catch (err) {
    console.error(err);
    errorEl.textContent = 'Erro ao salvar. Tente novamente.';
    errorEl.classList.remove('hidden');
  }
};

document.getElementById('chatModal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeChat();
});

document.getElementById('studentProfileModal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeStudentProfile();
});

document.getElementById('professorProfileModal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeProfessorProfile();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeChat(); closeStudentProfile(); closeProfessorProfile(); }
});
