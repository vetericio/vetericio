import type { ReactNode } from "react";
export const createFileRoute = () => (options: object) => ({...options,useSearch:()=>({})});
export const Link = ({children,to}:{children:ReactNode;to?:string}) => <a href={to || "#"}>{children}</a>;
export const useLocation = ({select}:{select: (v: {searchStr:string})=>string}) => select({searchStr:location.search});
export const useRouter = () => ({navigate: async ({search}:{search:Record<string,string>}) => history.pushState({}, "", location.pathname+"?"+new URLSearchParams(search).toString()),history:{push:(to:string)=>history.pushState({},"",to),replace:(to:string)=>history.replaceState({},"",to)}});
export const useNavigate = () => async () => {};
