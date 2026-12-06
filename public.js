const originalAccess=access;
const demoProfiles=[
 {id:'admin',label:'Admin',name:'administrador',email:'admin@apartados.local',password:'Admin123!'},
 {id:'teacher',label:'Docente',name:'docente',email:'docente@apartados.local',password:'Docente123!'},
 {id:'student',label:'Alumno',name:'alumno',email:'alumno@apartados.local',password:'Alumno123!'}
];
access=function(){return originalAccess()
 .replace('Entra con tu cuenta para gestionar tus apartados.','Elige un perfil y entra sin escribir tus datos.')
 .replace(/<details class="demo-accounts">[\s\S]*?<\/details>/,'')
 .replace('<form id="access-form">',`<button id="guest-login" class="primary public-guest-button" type="button">Entrar como visitante</button><div class="public-login-divider">O elige una cuenta de prueba</div><form id="access-form"><div class="demo-profile-picker" role="group" aria-label="Seleccionar cuenta de prueba">${demoProfiles.map(p=>`<button type="button" data-demo-profile="${p.id}" aria-pressed="false" aria-label="Llenar cuenta de ${p.name}">${p.label}</button>`).join('')}</div>`)
 .replace('Instalación local','Demo en tu navegador').replace('Los usuarios nuevos los da de alta el administrador.','Usa datos ficticios. Cada navegador tiene sus propias cuentas y apartados de prueba.')};
function fillDemoProfile(id,clearError=true){
 const form=document.querySelector('#access-form'),profile=demoProfiles.find(p=>p.id===id);if(!form||!profile)return;
 form.elements.email.value=profile.email;form.elements.password.value=profile.password;
 form.querySelectorAll('[data-demo-profile]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.demoProfile===id)));
 form.querySelector('[type=submit]').textContent=`Entrar como ${profile.name}`;
 if(clearError)document.querySelector('#access-message').textContent='';
}
const originalBindForms=bindForms;
bindForms=function(){
 originalBindForms();const form=document.querySelector('#access-form');if(!form)return;
 fillDemoProfile('admin',false);
 form.addEventListener('input',()=>{form.querySelectorAll('[data-demo-profile]').forEach(button=>button.setAttribute('aria-pressed','false'));form.querySelector('[type=submit]').textContent='Entrar'});
};
const originalProfile=profile;
profile=function(){if(!authUser?.guest)return originalProfile();return heading('Acceso de visitante','Explora la disponibilidad de espacios y equipos.')+'<section class="panel guest-note"><h2>Estás viendo una demostración</h2><p>Puedes consultar el calendario, los espacios, los equipos y los paquetes. Para registrar o gestionar apartados necesitas una cuenta asignada por el administrador.</p><button data-action="logout">Ir al login</button></section>'};
const originalNav=nav;
nav=function(){originalNav();if(authUser?.guest){document.querySelector('#nav').innerHTML=[['inicio','home','Resumen'],['calendario','calendar','Calendario'],['recursos','building','Espacios y equipos'],['paquetes','box','Paquetes']].map(([id,ico,label])=>`<a href="#${id}" ${page===id?'class="active" aria-current="page"':''}>${icon(ico)}${label}</a>`).join('');document.querySelector('#role-button').textContent='Visitante';document.querySelector('#role-label').textContent='Solo lectura'}};
const originalAllowed=actionAllowed;
actionAllowed=function(action,id){if(authUser?.guest&&!['close','logout','detail','resource-detail','filter','calendar-day','calendar-nav','calendar-view'].includes(action))return false;return originalAllowed(action,id)};
document.addEventListener('click',async event=>{
 const profileButton=event.target.closest('[data-demo-profile]');if(profileButton){fillDemoProfile(profileButton.dataset.demoProfile);return}
 const button=event.target.closest('#guest-login');if(!button)return;button.disabled=true;button.textContent='Abriendo…';
 try{acceptState(await api('guest',{method:'POST',body:'{}'}));location.hash='inicio';route()}catch(error){document.querySelector('#access-message').textContent=error.message;button.disabled=false;button.textContent='Entrar como visitante'}
});
if(authReady)route();
