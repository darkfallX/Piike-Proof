import { render } from "preact/compat";
import "@fontsource-variable/inter";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import "./styles/tokens.css";
import { Environment } from "./ui/shared";
import Ticket from "./ui/Ticket";
const code = location.pathname.split("/")[2]?.toUpperCase();
render(
  <Environment demo={document.body.dataset.demo === "true"}>
    <Ticket code={code} buyer={false} />
  </Environment>,
  document.getElementById("root")!,
);
