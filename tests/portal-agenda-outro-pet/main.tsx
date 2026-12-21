import "@/styles.css";
import { createRoot } from "react-dom/client";
import { PortalTutorClinica } from "@/routes/pet/$slug/portal";
createRoot(document.getElementById("root")!).render(<PortalTutorClinica slugDaClinica="clinica-qa-ficticia" />);
