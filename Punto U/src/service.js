import {createClient} from "@supabase/supabase-js";

const demo = import.meta.env.MODE === "demo";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
export const remote = !demo;
export const client = remote && /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(url) && key?.length>20 && !key.startsWith("sb_secret_")
  ? createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}}) : null;

export const campusEmail = value => /^[^@\s]+@uanl\.edu\.mx$/i.test(value.trim());
const fields = "id,nombre,avatar,photo_url,facultad,anio,bio,rating,total_reviews,quests_posted,quests_done,u_points,social_status,created_at";
const columns = table=>table==="usuarios"?fields:"*";

async function result(query) {
  const {data,error}=await query;
  if (error) throw error;
  return data;
}

export const api={
  get(table,params="") {
    let query=client.from(table).select(columns(table));
    const filters=new URLSearchParams(params);
    for (const [k,v] of filters) {
      if (k==="order") continue;
      if (k==="or") query=query.or(v.slice(1,-1));
      else if (v.startsWith("eq.")) query=query.eq(k,v.slice(3));
      else if (v.startsWith("in.(")) query=query.in(k,v.slice(4,-1).split(","));
      else throw Error("Invalid filter");
    }
    return result(query.order("created_at",{ascending:filters.get("order")==="created_at.asc"}));
  },
  insert(table,values) {
    return result(client.from(table).insert(values).select(columns(table)));
  },
  async patch(table,id,values) {
    const row=await result(client.from(table).update(values).eq("id",id).select(columns(table)).single());
    return [row];
  },
  transition(id,action) {
    return result(client.rpc("pu_transition",{p_id:id,p_action:action}).single());
  },
  review(id,stars,text) {
    return result(client.rpc("pu_review",{p_id:id,p_stars:stars,p_text:text}).single());
  }
};

export function subscribe(table,callback) {
  if(!client) return ()=>{};
  const channel=client.channel("pu-"+table)
    .on("postgres_changes",{event:"*",schema:"public",table},callback).subscribe();
  window.addEventListener("focus",callback);
  return ()=>{window.removeEventListener("focus",callback);void client.removeChannel(channel)};
}
