// One text face and one mono. (The app uses Inter; it is not a docs dependency yet.)
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/inter/opsz.css";
import "@fontsource-variable/jetbrains-mono";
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
