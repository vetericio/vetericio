import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { resolve } from "node:path";
const files = {
  "@tanstack/react-router":"router.tsx",
  "@/integrations/supabase/client":"dados.ts",
  "@/lib/admin-clinic-context":"admin.ts",
  "@/lib/oricse-storage":"storage.ts",
  "@/lib/portal-document.functions":"dados.ts",
  "@/lib/public-clinic-site":"dados.ts",
};
export default defineConfig({
 plugins:[tailwindcss()],
 resolve:{alias:[...Object.entries(files).map(([find,file])=>({find,replacement:resolve("tests/portal-agenda-outro-pet",file)})),{find:"@",replacement:resolve(process.env.ORICSE_QA_TREE || ".", "src")}]},
 server:{host:"127.0.0.1",port:4235,strictPort:true}
});
