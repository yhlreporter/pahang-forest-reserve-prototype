// Fades the landing section away to reveal the main section.
export function initLanding({ onEnter } = {}) {
  const landing = document.getElementById('landing');
  const main = document.getElementById('main');
  const btn = document.getElementById('enter-btn');
  document.body.classList.add('is-landing');

  document.querySelectorAll('.js-year').forEach((el) => {
    el.textContent = new Date().getFullYear();
  });

  btn.addEventListener('click', () => {
    landing.classList.add('is-hidden');
    landing.setAttribute('aria-hidden', 'true');
    main.setAttribute('aria-hidden', 'false');
    document.body.classList.remove('is-landing');
    if (onEnter) onEnter();
  });
}
