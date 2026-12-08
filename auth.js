
let appScriptLoaded = false;

const authScreen = document.getElementById('auth-screen');
const authForm = document.getElementById('auth-form');
const authEmail = document.getElementById('auth-email');
const authPassword = document.getElementById('auth-password');
const authMessage = document.getElementById('auth-message');
const signupButton = document.getElementById('signup-button');

function showAuthMessage(message) {
  authMessage.textContent = message;
}

async function startApp(user) {
  window.YORISOI_STORAGE_KEY =
    `yorisoi-carte-data-v1:${user.id}`;

  authScreen.classList.add('auth-hidden');
  document.querySelector('.app-shell')
    .classList.add('authenticated');

  if (appScriptLoaded) return;

  appScriptLoaded = true;

  const script = document.createElement('script');
  script.src = 'app.js';

  script.onerror = () => {
    appScriptLoaded = false;
    showAuthMessage('アプリの読み込みに失敗しました。');
  };

  document.body.appendChild(script);
}

authForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const email = authEmail.value.trim();
  const password = authPassword.value;

  showAuthMessage('ログイン中です…');

  const { data, error } =
    await supabaseClient.auth.signInWithPassword({
      email,
      password
    });

  if (error) {
    showAuthMessage('ログインできませんでした。入力内容を確認してください。');
    return;
  }

  await startApp(data.user);
});

signupButton.addEventListener('click', async () => {
  const email = authEmail.value.trim();
  const password = authPassword.value;

  if (!email || password.length < 8) {
    showAuthMessage('メールアドレスと8文字以上のパスワードを入力してください。');
    return;
  }

  showAuthMessage('新規登録中です…');

  const { data, error } =
    await supabaseClient.auth.signUp({
      email,
      password
    });

  if (error) {
    showAuthMessage('登録できませんでした。入力内容を確認してください。');
    return;
  }

  if (data.session && data.user) {
    await startApp(data.user);
  } else {
    showAuthMessage('確認メールを確認してください。メール認証後にログインできます。');
  }
});

supabaseClient.auth.onAuthStateChange((event, session) => {
  if (session?.user) {
    startApp(session.user);
  } else if (event === 'SIGNED_OUT') {
    document.querySelector('.app-shell')
      .classList.remove('authenticated');
    authScreen.classList.remove('auth-hidden');
  }
});

supabaseClient.auth.getSession().then(({ data, error }) => {
  if (error) {
    showAuthMessage('ログイン状態を確認できませんでした。');
    return;
  }

  if (data.session?.user) {
    startApp(data.session.user);
  }
});
