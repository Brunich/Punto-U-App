import React,{useEffect,useState} from "react";
import {useLanguage} from "./i18n/LanguageProvider.jsx";
import {FACULTADES,YEAR_OPTIONS} from "./i18n/translations.js";
import {api,client,campusEmail} from "./service.js";

const pendingKey="pu.pendingEmail";
function pendingEmail(){
  try {
    const pending=JSON.parse(sessionStorage.getItem(pendingKey));
    const age=Date.now()-pending?.sentAt;
    if(age>=0 && age<600000 && typeof pending.email==="string" && campusEmail(pending.email)) return pending;
    sessionStorage.removeItem(pendingKey);
  } catch { /* El almacenamiento puede estar desactivado. */ }
  return null;
}
function rememberPending(pending){
  try {
    if(pending) sessionStorage.setItem(pendingKey,JSON.stringify(pending));
    else sessionStorage.removeItem(pendingKey);
  } catch { /* La confirmación sigue disponible en esta pantalla. */ }
}

export function PortfolioLink() {
  const {lang}=useLanguage();
  return <a className="portfolio-link" href="https://bruno-portfolio-azure.vercel.app" target="_blank" rel="noopener noreferrer">
    {lang==="es"?"Portafolio de Bruno Salas":"Bruno Salas’ portfolio"} <span aria-hidden="true">↗</span>
  </a>;
}

export default function EmailEntry({onDone,brand}) {
  const {lang,t,toggleLang,facultyLabel,yearLabel}=useLanguage();
  const es=lang==="es";
  const [pending]=useState(pendingEmail);
  const [step,setStep]=useState(pending?"code":"email");
  const [email,setEmail]=useState(pending?.email||"");
  const [code,setCode]=useState("");
  const [busy,setBusy]=useState(Boolean(client));
  const [message,setMessage]=useState("");
  const [deadlines,setDeadlines]=useState(()=>pending?{[pending.email]:pending.sentAt+60000}:{});
  const [now,setNow]=useState(Date.now);
  const [name,setName]=useState("");
  const [building,setBuilding]=useState("");
  const [year,setYear]=useState("");
  const [uid,setUid]=useState(null);
  const address=email.trim().toLowerCase();
  const unavailable=es?"No se pudo conectar con Punto U. Inténtalo más tarde.":"Could not connect to Punto U. Please try again later.";
  const deadline=deadlines[address]||0;
  const cooldown=Math.max(0,Math.ceil((deadline-now)/1000));
  function startCooldown(sentAt){
    setNow(sentAt);
    setDeadlines(previous=>({...previous,[address]:sentAt+60000}));
  }
  useEffect(()=>{
    if(!cooldown) return;
    const sync=()=>setNow(Date.now());
    const timer=setTimeout(sync,Math.min(1000,Math.max(1,deadline-Date.now())));
    document.addEventListener("visibilitychange",sync);
    return ()=>{
      clearTimeout(timer);
      document.removeEventListener("visibilitychange",sync);
    };
  },[deadline,now]);

  async function resolveUser(user) {
    if (!user?.email_confirmed_at || !campusEmail(user.email || "")) {
      await client.auth.signOut({scope:"local"});
      throw Error("domain");
    }
    rememberPending(null);
    setCode("");
    setUid(user.id);
    setEmail(user.email);
    setStep("retry");
    const [profile]=await api.get("usuarios","id=eq."+user.id);
    if (profile) onDone(profile);
    else setStep("profile");
  }
  useEffect(()=>{
    let active=true;
    if (!client) return;
    client.auth.getSession().then(async ({data,error})=>{
      if(!active) return;
      if(error) throw error;
      if(!data.session) return;
      setBusy(true);
      const response=await client.auth.getUser();
      if(response.error) throw response.error;
      if(active) await resolveUser(response.data.user);
    }).catch(()=>{if(active)setMessage(unavailable)}).finally(()=>{if(active)setBusy(false)});
    return ()=>{active=false};
  },[]);

  function deliveryMessage(error){
    if(error.code==="email_address_not_authorized" || error.code==="email_provider_disabled" || error.code==="signup_disabled")
      return es?"El envío a estudiantes aún no está habilitado. Puedes explorar la demo sin registrarte.":"Student email delivery is not enabled yet. Explore the demo without signing up.";
    if(error.code==="over_email_send_rate_limit")
      return es?"Se alcanzó el límite de correos. Si ya recibiste uno, usa el código más reciente.":"Email limit reached. If you received a code, use the latest one.";
    if(error.status===429)
      return es?"Espera un minuto antes de pedir otro código.":"Wait a minute before requesting another code.";
    return unavailable;
  }
  async function send() {
    if (!campusEmail(address)) {
      setMessage(es?"Usa tu correo @uanl.edu.mx.":"Use your @uanl.edu.mx address.");
      return;
    }
    if (cooldown || busy) return;
    setMessage("");setBusy(true);
    try {
      const {error}=await client.auth.signInWithOtp({email:address,options:{shouldCreateUser:true}});
      if (error) throw error;
      const sentAt=Date.now();
      rememberPending({email:address,sentAt});
      setStep("code");setCode("");startCooldown(sentAt);
      setMessage(es?"Código enviado. Si no lo ves, revisa el correo no deseado.":"Code sent. Check your spam folder if it’s missing.");
    } catch(e) {
      if(e.status===429) startCooldown(Date.now());
      setMessage(deliveryMessage(e));
    } finally {setBusy(false)}
  }
  async function submit(event) {
    event.preventDefault();
    if(!client||busy||(step==="code" && code.length!==8))return;
    if(step==="email")return send();
    setMessage(""); setBusy(true);
    try {
      if (step==="code") {
        const {data,error}=await client.auth.verifyOtp({type:"email",email:address,token:code});
        if(error) {
          setMessage(error.status===429 ? deliveryMessage(error) : error.status===403 || error.status===400?(es?"El código venció o es incorrecto. Revisa el correo o solicita otro.":"Invalid or expired code. Check your email or request another."):unavailable);
          return;
        }
        await resolveUser(data.user);
      } else if(step==="retry") {
        const {data,error}=await client.auth.getUser();
        if(error) throw error;
        await resolveUser(data.user);
      } else {
        const nombre=name.trim().replace(/\s+/g," ");
        if(!nombre||!building||!year||!uid)return;
        const [profile]=await api.insert("usuarios",{id:uid,nombre,avatar:nombre.split(" ").map(w=>w[0]).join("").toUpperCase().slice(0,2),
          facultad:FACULTADES.find(f=>f.id===building).label,anio:year});
        onDone(profile);
      }
    } catch {setMessage(unavailable)} finally {setBusy(false)}
  }
  async function reset() {
    if (uid) {
      const {error}=await client.auth.signOut({scope:"local"});
      if(error){setMessage(unavailable);return}
    }
    rememberPending(null);
    setUid(null);setMessage("");setCode("");setStep("email");setName("");setBuilding("");setYear("");
  }
  const copy={
    email:es?["Entra a Punto U","Te enviaremos un código al correo de la universidad. No necesitas contraseña.","Enviar código"]:["Sign in to Punto U","Get a code by university email. No password needed.","Send code"],
    code:es?["Revisa tu correo","Escribe los 8 dígitos que enviamos a "+address,"Confirmar código"]:["Check your email","Enter the 8-digit code sent to "+address,"Confirm code"],
    profile:es?["Crea tu perfil","Tu nombre, facultad y año serán visibles en Punto U. Tu correo es privado.","Guardar y entrar"]:["Create your profile","Your name, faculty and year are visible in Punto U. Your email stays private.","Save and enter"],
    retry:es?["Correo confirmado","Falta cargar tu perfil.","Reintentar"]:["Email confirmed","Your profile has not loaded yet.","Retry"]
  }[step];
  return <main className="welcome">
    {brand}
    <section>
      <header><span>UANL · {es?"Correo universitario":"University email"}</span><button className="lang" onClick={()=>{setMessage("");toggleLang()}} aria-label={t.language}>{t.languageShort}</button></header>
      <form className="email-entry" onSubmit={submit}>
        <h1>{copy[0]}</h1><p>{copy[1]}</p>
        {step==="email"&&<label>{es?"Correo universitario":"University email"}
          <input required disabled={busy} type="email" autoComplete="email" autoCapitalize="none" placeholder="nombre@uanl.edu.mx" value={email} onChange={e=>{setNow(Date.now());setEmail(e.target.value);setMessage("")}}/>
        </label>}
        {step==="code"&&<label>{es?"Código de acceso":"Sign-in code"}
          <input required readOnly={busy} autoFocus inputMode="numeric" autoComplete="one-time-code" minLength={8} maxLength={24} pattern="[0-9]{8}" value={code} onChange={e=>{const digits=e.target.value.replace(/\D/g,"");setCode(digits.length>8?"":digits);setMessage(digits.length>8?(es?"Pega solo los 8 dígitos del código.":"Paste only the 8 digits of the code."):"")}}/>
        </label>}
        {step==="profile"&&<>
          <label>{es?"Nombre":"Name"}<input required maxLength={60} autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/></label>
          <label>{es?"Facultad":"Faculty"}<select required value={building} onChange={e=>setBuilding(e.target.value)}>
            <option value="">{es?"Elige tu facultad":"Select faculty"}</option>
            {FACULTADES.filter(f=>!["rectoria","estadio","cafeteria","biblioteca"].includes(f.id)).map(f=><option key={f.id} value={f.id}>{facultyLabel(f.id)}</option>)}
          </select></label>
          <label>{es?"Año":"Year"}<select required value={year} onChange={e=>setYear(e.target.value)}>
            <option value="">{es?"Selecciona el año":"Select year"}</option>
            {YEAR_OPTIONS.map(y=><option value={y.es} key={y.es}>{yearLabel(y.es)}</option>)}
          </select></label>
        </>}
        {(!client||message)&&<p role="status">{message||unavailable}</p>}
        <button className="enter" disabled={!client || busy || (step==="code"&&code.length!==8) || (step==="email"&&cooldown>0) || (step==="profile"&&!name.trim())}>
          {busy?(es?"Un momento…":"Please wait…"):copy[2]}{step==="email"&&cooldown>0?" ("+cooldown+" s)":""}
        </button>
        {step==="code"&&<button className="text-action" type="button" disabled={busy||cooldown>0} onClick={send}>{es?"Reenviar código":"Resend code"}{cooldown>0?" ("+cooldown+" s)":""}</button>}
        {step!=="email"&&<button className="text-action" type="button" disabled={busy} onClick={reset}>{es?"Cambiar correo":"Change email"}</button>}
        {step==="email"&&<p className="local-note">{es?"Si es tu primera vez, podrás crear tu perfil al confirmar tu correo.":"New here? Create your profile after confirming your email."}</p>}
        {import.meta.env.BASE_URL==="/acceso/" && (step==="email"||step==="code") &&
          <a className="demo-return" href="/">{es?"Explorar la demo sin cuenta":"Explore the demo without an account"}</a>}
      </form>
      <PortfolioLink/>
    </section>
  </main>;
}
