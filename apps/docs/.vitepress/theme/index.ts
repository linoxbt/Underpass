// The same faces as the site: Geist, and Geist Mono for code and numbers.
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import { inBrowser, useRoute, type Theme } from "vitepress";
import DefaultTheme from "vitepress/theme";
import { h, nextTick, onMounted, watch } from "vue";
import Banner from "./Banner.vue";
import "./style.css";

/**
 * Doc pages render their own <main>; the home layout has none. There the content area is
 * marked as the page's main landmark, so a screen reader can jump straight to it.
 */
function markMain() {
  const content = document.getElementById("VPContent");
  if (!content) return;
  if (content.querySelector("main")) content.removeAttribute("role");
  else content.setAttribute("role", "main");
}

export default {
  extends: DefaultTheme,
  Layout: () => h(DefaultTheme.Layout, null, { "layout-top": () => h(Banner) }),
  setup() {
    if (!inBrowser) return;
    const route = useRoute();
    onMounted(markMain);
    watch(
      () => route.path,
      () => void nextTick(markMain),
    );
  },
} satisfies Theme;
