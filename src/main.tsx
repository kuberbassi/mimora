import React from "react";
import ReactDOM from "react-dom/client";
import { MotionConfig } from "motion/react";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { PickerWindow } from "./components/PickerWindow";
import "./index.css";

const isPicker = window.location.hash.includes("picker");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user">
      <ErrorBoundary fullScreen>
        {isPicker ? <PickerWindow /> : <App />}
      </ErrorBoundary>
    </MotionConfig>
  </React.StrictMode>
);
