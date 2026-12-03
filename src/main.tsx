import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { PickerWindow } from "./components/PickerWindow";
import "./index.css";

const isPicker = window.location.hash.includes("picker");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {isPicker ? <PickerWindow /> : <App />}
  </React.StrictMode>
);
