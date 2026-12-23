import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { initI18n } from "./i18n";

// 先把界面语言和翻译加载好再挂载，首屏就是正确的语言；加载失败也照样挂载（用中文兜底）
void initI18n()
  .catch((error: unknown) => console.error("[i18n] 初始化失败", error))
  .finally(() => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
