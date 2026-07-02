import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  addDoc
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
const db = getFirestore(app);

// ===== AULAS E PREÇOS (ANÚNCIOS) CRIADOS PELO PROFESSOR =====
// Substituem o antigo card fixo "Aula Individual de Canto". Agora o professor
// edita/cria esses anúncios pelo painel (products no Firestore).
let products = [];
let allCourses = [];

// Garante que, na primeiríssima vez que o site rodar, exista pelo menos o
// anúncio original "Aula Individual de Canto" — já editável pelo professor
// no painel dele a partir daí. Não recria se o professor já tiver excluído
// ou alterado o documento (usa um ID fixo, então roda no máximo uma vez).
async function seedDefaultProductIfNeeded() {
  const ref = doc(db, "products", "aula-individual-canto");
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: "aula-individual-canto",
        title: "Aula Individual de Canto",
        category: "Canto",
        desc: "Um espaço íntimo e sensível, presencial ou online, pra tu cuidar da tua voz com verdade. Não precisa experiência, só vontade.",
        price: "R$ 90,00",
        priceInfo: "por aula · Primeira aula experimental gratuita",
        duration: "1 hora",
        createdAt: Date.now()
      });
    }
  } catch (err) {
    console.error("Não foi possível verificar/criar o anúncio padrão:", err);
  }
}

// ===== INICIALIZAÇÃO =====
document.addEventListener('DOMContentLoaded', async () => {
  initRevealObserver();
  initNavScroll();
  initMobileMenu();
  await seedDefaultProductIfNeeded();
  renderDynamicProducts();
  renderDynamicCourses();
});

// ===== REVEAL ANIMATION =====
function initRevealObserver() {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) entry.target.classList.add('visible');
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
  document.querySelectorAll('.reveal').forEach(el => observer.observe(el));
}

// ===== NAVEGAÇÃO =====
function initNavScroll() {
  const sections = document.querySelectorAll('section[id]');
  const navLinks = document.querySelectorAll('header nav a');
  window.addEventListener('scroll', () => {
    let current = '';
    sections.forEach(section => {
      if (window.scrollY >= section.offsetTop - 120) current = section.getAttribute('id');
    });
    navLinks.forEach(link => {
      link.classList.remove('active');
      link.classList.add('text-[var(--fg-muted)]');
      if (link.getAttribute('href') === '#' + current) {
        link.classList.add('active');
        link.classList.remove('text-[var(--fg-muted)]');
      }
    });
  });
  document.querySelectorAll('a[href^="#"]').forEach(a => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const target = document.querySelector(a.getAttribute('href'));
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      closeMobileMenu();
    });
  });
}

window.scrollToSection = function(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

// ===== MOBILE MENU =====
function initMobileMenu() {
  const toggle = document.getElementById('mobileToggle');
  if (toggle) {
    toggle.addEventListener('click', () => {
      document.getElementById('mobileNav').classList.toggle('hidden');
    });
  }
}
function closeMobileMenu() {
  const menu = document.getElementById('mobileNav');
  if (menu) menu.classList.add('hidden');
}

// ===== AULAS E PREÇOS DINÂMICOS (ANÚNCIOS CRIADOS PELO PROFESSOR) =====
async function renderDynamicProducts() {
  const container = document.getElementById('dynamic-products-container');
  if (!container) return;

  const snap = await getDocs(collection(db, "products"));
  products = snap.docs.map(d => ({ id: d.id, ...d.data() }));

  if (products.length === 0) {
    container.innerHTML = '';
    return;
  }

  container.innerHTML = products.map(p => `
    <div class="reveal">
      <article class="course-card bg-[var(--card)] border border-[var(--border)] rounded-3xl overflow-hidden h-full flex flex-col cursor-pointer" onclick="openProductDetail('${p.id}')">
        <div class="relative h-48 overflow-hidden">
          <img src="${p.coverImage || `https://picsum.photos/seed/${p.id}/500/300.jpg`}" alt="${p.title}" class="w-full h-full object-cover"/>
        </div>
        <div class="p-6 flex-1 flex flex-col">
          <span class="tag mb-3 self-start" style="background:var(--accent-glow);color:var(--accent-light);">${p.category || 'Aula'}</span>
          <h3 class="font-display text-xl font-bold mb-3">${p.title}</h3>
          <p class="text-sm text-[var(--fg-soft)] flex-1">${p.desc || ''}</p>
          <p class="text-sm font-semibold mt-4" style="color:var(--accent-light);">${p.price || ''}${p.priceInfo ? ' · ' + p.priceInfo : ''}</p>
        </div>
      </article>
    </div>
  `).join('');

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => { if (entry.isIntersecting) entry.target.classList.add('visible'); });
  }, { threshold: 0.1 });
  container.querySelectorAll('.reveal').forEach(el => observer.observe(el));
}

window.openProductDetail = function(id) {
  const product = products.find(p => p.id === id);
  if (!product) return;

  document.getElementById('detail-tag').textContent = product.category || 'Aula';
  document.getElementById('detail-tag').style.background = 'var(--accent-glow)';
  document.getElementById('detail-tag').style.color = 'var(--accent-light)';
  document.getElementById('detail-title').textContent = product.title;
  const coverEl = document.getElementById('detail-cover');
  if (product.coverImage) {
    coverEl.src = product.coverImage;
    coverEl.alt = product.title;
    coverEl.classList.remove('hidden');
  } else {
    coverEl.classList.add('hidden');
  }
  document.getElementById('detail-desc').textContent = product.desc || '';
  document.getElementById('detail-highlights').innerHTML = '';
  document.getElementById('detail-price').textContent = product.price || '';
  document.getElementById('detail-price').style.color = 'var(--accent-light)';
  document.getElementById('detail-price-info').textContent = product.priceInfo || '';
  document.getElementById('detail-duration').textContent = product.duration || '';

  const ctaBtn = document.getElementById('detail-cta');
  ctaBtn.textContent = 'Quero Me Inscrever';
  ctaBtn.className = 'btn-primary w-full text-center';
  ctaBtn.onclick = () => {
    closeDetailModal();
    setTimeout(() => openEnrollModal(id), 300);
  };

  document.getElementById('detailModal').classList.add('active');
  document.body.style.overflow = 'hidden';
};

window.closeDetailModal = function() {
  document.getElementById('detailModal').classList.remove('active');
  document.body.style.overflow = '';
};

document.getElementById('detailModal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeDetailModal();
});

// ===== MODAL DE INSCRIÇÃO =====
window.openEnrollModal = function(id) {
  const modal = document.getElementById('enrollModal');
  document.getElementById('modal-course-id').value = id;

  if (id === 'experimental') {
    document.getElementById('modal-title').textContent = 'Agendar Aula Experimental';
    document.getElementById('modal-subtitle').textContent = 'Preencha para garantir sua vaga';
  } else {
    const product = products.find(p => p.id === id);
    document.getElementById('modal-title').textContent = 'Inscrição';
    document.getElementById('modal-subtitle').textContent = product ? product.title : 'Preencha para garantir sua vaga';
  }

  modal.classList.add('active');
  document.body.style.overflow = 'hidden';
};

window.closeModal = function() {
  document.getElementById('enrollModal').classList.remove('active');
  document.body.style.overflow = '';
};

document.getElementById('enrollModal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeModal();
});

window.submitEnroll = async function(e) {
  e.preventDefault();
  const name = document.getElementById('enroll-name').value;
  const email = document.getElementById('enroll-email').value;
  const phone = document.getElementById('enroll-phone').value;
  const message = document.getElementById('enroll-message').value;
  const productId = document.getElementById('modal-course-id').value;
  const product = products.find(p => p.id === productId);

  // Salva no Firestore (coleção "requests")
  const id = Date.now();
  await setDoc(doc(db, "requests", String(id)), {
    id,
    name, email, phone, message,
    course: product ? product.title : 'Aula Experimental',
    date: new Date().toISOString(),
    status: 'Pendente'
  });

  closeModal();
  showToast(`Obrigada, ${name}! Recebemos tua inscrição. Em breve entraremos em contato.`);
  document.getElementById('enrollForm').reset();
};

// ===== TOAST =====
window.showToast = function(msg) {
  const toast = document.getElementById('toast');
  document.getElementById('toast-msg').textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 4000);
};

// ===== FECHAR MODAIS COM ESC =====
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeModal();
    closeDetailModal();
  }
});

// ===== PARALLAX NOS ORBS =====
let mouseX = 0, mouseY = 0;
document.addEventListener('mousemove', (e) => {
  mouseX = (e.clientX / window.innerWidth - 0.5);
  mouseY = (e.clientY / window.innerHeight - 0.5);
});
function animateOrbs() {
  document.querySelectorAll('.glow-orb').forEach((orb, i) => {
    const speed = (i + 1) * 8;
    orb.style.transform = `translate(${mouseX * speed}px, ${mouseY * speed}px)`;
  });
  requestAnimationFrame(animateOrbs);
}
animateOrbs();

// ===== CURSOS DINÂMICOS (criados pelo professor) =====
async function renderDynamicCourses() {
  const container = document.getElementById('dynamic-courses-container');
  if (!container) return;

  const snap = await getDocs(collection(db, "courses"));
  const professorCourses = snap.docs.map(d => d.data());

  if (professorCourses.length === 0) {
    container.innerHTML = '';
    return;
  }

  container.innerHTML = professorCourses.map(c => `
    <div class="reveal course-card bg-[var(--card)] border border-[var(--border)] rounded-3xl overflow-hidden h-full flex flex-col cursor-pointer" onclick="openDynamicDetail(${c.id})">
      <div class="relative h-48 overflow-hidden">
        <img src="${c.coverImage || `https://picsum.photos/seed/${c.id}/500/300.jpg`}" alt="${c.title}" class="w-full h-full object-cover"/>
        <div class="absolute inset-0 bg-gradient-to-t from-[var(--card)] to-transparent"></div>
      </div>
      <div class="p-6 flex-1 flex flex-col">
        <span class="tag mb-3 self-start" style="background:var(--sage-glow);color:var(--sage);">Curso Online</span>
        <h3 class="font-display text-xl font-bold mb-3">${c.title}</h3>
        <p class="text-sm text-[var(--fg-muted)] flex-1 mb-4">${c.desc || 'Sem descrição'}</p>
        <div class="flex items-center gap-4 text-xs text-[var(--fg-muted)] pt-4 border-t border-[var(--border)]">
          <span><i class="fas fa-video mr-1"></i> ${(c.lessons || []).filter(l => l.type === 'video').length} Vídeos</span>
          <span><i class="fas fa-file-pdf mr-1"></i> ${(c.lessons || []).filter(l => l.type === 'pdf').length} PDFs</span>
        </div>
      </div>
    </div>
  `).join('');

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => { if (entry.isIntersecting) entry.target.classList.add('visible'); });
  }, { threshold: 0.1 });
  container.querySelectorAll('.reveal').forEach(el => observer.observe(el));

  allCourses = professorCourses;
}

window.openDynamicDetail = async function(id) {
  const snap = await getDocs(collection(db, "courses"));
  const course = snap.docs.map(d => d.data()).find(c => c.id === id);
  if (!course) return;

  document.getElementById('detail-tag').textContent = "Curso Online";
  document.getElementById('detail-tag').style.background = "var(--sage-glow)";
  document.getElementById('detail-tag').style.color = "var(--sage)";
  document.getElementById('detail-title').textContent = course.title;
  const coverEl = document.getElementById('detail-cover');
  if (course.coverImage) {
    coverEl.src = course.coverImage;
    coverEl.alt = course.title;
    coverEl.classList.remove('hidden');
  } else {
    coverEl.classList.add('hidden');
  }
  document.getElementById('detail-desc').textContent = course.desc || 'Curso de formação artística e vocal.';
  document.getElementById('detail-price').textContent = "Gratuito";
  document.getElementById('detail-price').style.color = "var(--sage)";
  document.getElementById('detail-price-info').textContent = "Acesso pelo painel do aluno";
  document.getElementById('detail-duration').textContent = (course.lessons || []).length + " Módulos";

  document.getElementById('detail-highlights').innerHTML = `
    <div class="flex items-start gap-3">
      <div class="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5" style="background:var(--sage-glow);color:var(--sage);">
        <i class="fas fa-video text-xs"></i>
      </div>
      <p class="text-sm text-[var(--fg-soft)]">${(course.lessons || []).filter(l => l.type === 'video').length} Videoaulas disponíveis</p>
    </div>
    <div class="flex items-start gap-3">
      <div class="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5" style="background:var(--sage-glow);color:var(--sage);">
        <i class="fas fa-file-pdf text-xs"></i>
      </div>
      <p class="text-sm text-[var(--fg-soft)]">${(course.lessons || []).filter(l => l.type === 'pdf').length} Materiais em PDF para leitura</p>
    </div>
    <div class="flex items-start gap-3">
      <div class="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5" style="background:var(--sage-glow);color:var(--sage);">
        <i class="fas fa-comments text-xs"></i>
      </div>
      <p class="text-sm text-[var(--fg-soft)]">Espaço para comentários e dúvidas</p>
    </div>
  `;

  const ctaBtn = document.getElementById('detail-cta');
  ctaBtn.textContent = 'Ir para a Área do Aluno';
  ctaBtn.className = 'btn-primary w-full text-center';
  ctaBtn.onclick = () => { window.location.href = 'aluno.html'; };

  document.getElementById('detailModal').classList.add('active');
  document.body.style.overflow = 'hidden';
};

// ===== ACOMPANHAR AULA EXPERIMENTAL =====
window.openExperimentalCheck = function() {
  document.getElementById('checkExpModal').classList.add('active');
  document.body.style.overflow = 'hidden';
};

window.closeCheckExp = function() {
  document.getElementById('checkExpModal').classList.remove('active');
  document.body.style.overflow = '';
  document.getElementById('checkExpForm').classList.remove('hidden');
  document.getElementById('checkExpResult').classList.add('hidden');
  document.getElementById('check-exp-email').value = '';
};

window.checkExperimentalRequest = async function() {
  const email = document.getElementById('check-exp-email').value.trim().toLowerCase();
  if (!email) return showToast('Digite um e-mail válido.');

  // Busca no Firestore por todas as requests e filtra por email
  const snap = await getDocs(collection(db, "requests"));
  const requests = snap.docs.map(d => d.data());
  const req = requests.find(r => r.email.toLowerCase() === email);

  if (!req) {
    showToast('Nenhum pedido encontrado para este e-mail.');
    return;
  }

  document.getElementById('checkExpForm').classList.add('hidden');
  document.getElementById('checkExpResult').classList.remove('hidden');

  document.getElementById('exp-status-box').innerHTML = `
    <p class="text-sm text-[var(--fg-muted)]">Curso: <span class="text-[var(--fg-soft)]">${req.course}</span></p>
    <p class="text-sm text-[var(--fg-muted)] mt-1">Status:
      <span class="status-badge ${req.status === 'Pendente' ? 'status-pendente' : 'status-confirmado'}">${req.status}</span>
    </p>
    ${req.message ? `<p class="text-sm text-[var(--fg-muted)] mt-2 italic">Sua mensagem: "${req.message}"</p>` : ''}
    ${(req.meetLink || req.materialUrl) ? `
      <div class="mt-4 pt-4 border-t border-[var(--border)] flex gap-2 flex-wrap">
        ${req.meetLink ? `<a href="${req.meetLink}" target="_blank" rel="noopener noreferrer" class="btn-sage py-2 px-4 text-xs inline-flex items-center"><i class="fas fa-video mr-1"></i>Entrar na Videochamada</a>` : ''}
        ${req.materialUrl ? `<a href="${req.materialUrl}" target="_blank" rel="noopener noreferrer" class="btn-secondary py-2 px-4 text-xs inline-flex items-center"><i class="fas fa-download mr-1"></i>Baixar Material</a>` : ''}
      </div>
    ` : ''}
  `;

  await renderExpChat(email);
};

async function renderExpChat(email) {
  const body = document.getElementById('exp-chat-body');
  const chatDoc = await getDoc(doc(db, "chats", email));
  const messages = chatDoc.exists() ? (chatDoc.data().messages || []) : [];

  if (messages.length === 0) {
    body.innerHTML = `<p class="text-center text-[var(--fg-muted)] text-sm m-auto">Ainda não há mensagens do professor.</p>`;
    return;
  }
  body.innerHTML = messages.map(m => `
    <div class="chat-bubble ${m.sender === 'prof' ? 'prof' : 'student'}">${m.text}</div>
  `).join('');
  body.scrollTop = body.scrollHeight;
}

window.sendExpChat = async function(event) {
  event.preventDefault();
  const email = document.getElementById('check-exp-email').value.trim().toLowerCase();
  const text = document.getElementById('exp-chat-input').value.trim();
  if (!text) return;

  const chatRef = doc(db, "chats", email);
  const chatDoc = await getDoc(chatRef);
  const messages = chatDoc.exists() ? (chatDoc.data().messages || []) : [];
  messages.push({ sender: 'student', text, time: Date.now() });

  await setDoc(chatRef, { id: email, messages }, { merge: true });

  document.getElementById('exp-chat-input').value = '';
  await renderExpChat(email);
  showToast('Mensagem enviada ao professor!');
};

// Estilos inline para chat
document.styleSheets[0].insertRule(`.chat-bubble { max-width: 80%; padding: 10px 14px; border-radius: 12px; font-size: 14px; line-height: 1.4; }`, 0);
document.styleSheets[0].insertRule(`.chat-bubble.prof { background: var(--accent-glow); color: var(--fg); border-bottom-right-radius: 2px; margin-left: auto; }`, 1);
document.styleSheets[0].insertRule(`.chat-bubble.student { background: var(--card-hover); color: var(--fg-soft); border-bottom-left-radius: 2px; }`, 2);
document.styleSheets[0].insertRule(`.status-badge { padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 600; text-transform: uppercase; }`, 3);
document.styleSheets[0].insertRule(`.status-pendente { background: rgba(217,164,65,0.15); color: var(--gold); }`, 4);
document.styleSheets[0].insertRule(`.status-confirmado { background: var(--sage-glow); color: var(--sage); }`, 5);

document.getElementById('checkExpModal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeCheckExp();
});
