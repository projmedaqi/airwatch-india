const dashboardHeader = document.querySelector(".site-header");
const dashboardLinks = [...dashboardHeader.querySelectorAll('nav a[href^="#"]')];
const dashboardSections = dashboardLinks.map(link => document.querySelector(link.hash));
let navigationFrame = 0;

function updateCurrentSection() {
  navigationFrame = 0;
  const cutoff = dashboardHeader.offsetHeight + 80;
  let currentIndex = -1;
  for (const [index, heading] of dashboardSections.entries()) {
    if (heading && heading.getBoundingClientRect().top <= cutoff) currentIndex = index;
  }
  // The final heading may be unable to reach the header on a tall viewport.
  if (Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight - 2) {
    currentIndex = dashboardLinks.length - 1;
  }
  dashboardLinks.forEach((link, index) => {
    if (index === currentIndex) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
}

function scheduleNavigation() {
  if (!navigationFrame) navigationFrame = requestAnimationFrame(updateCurrentSection);
}

document.addEventListener("scroll", scheduleNavigation, { passive: true });
window.addEventListener("resize", scheduleNavigation);
window.addEventListener("hashchange", scheduleNavigation);
const dashboardLayout = new ResizeObserver(scheduleNavigation);
dashboardLayout.observe(document.querySelector("main"));
scheduleNavigation();
