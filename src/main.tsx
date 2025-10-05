
  import { createRoot } from "react-dom/client";
  import App from "./App";
  // Ensure component global overrides are loaded (globals.css contains the body background rules)
  import "./styles/globals.css";
  import "./index.css";

  createRoot(document.getElementById("root")!).render(<App />);
  