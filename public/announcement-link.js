// Browser-safe syntactic check, aligned with bound-3 basicPublicLink in
// backend/intake/risk-policy.mjs at d355af491bbd1f2d76dfacdc6a6d9cc883df42a2.
// Not DNS validation, link reachability, content verification or a malware guarantee.
export function basicAnnouncementLink(u){
 try{
  if(typeof u!=='string'||u.length>2048||/[\x00-\x20\x7f\\]/.test(u))return false;
  const x=new URL(u),h=x.hostname.toLowerCase();
  if(x.protocol!=='https:'||x.username||x.password||x.port||!h.includes('.')||h.endsWith('.')||
    /^(?:\d{1,3}\.){3}\d{1,3}$/.test(h)||h.startsWith('[')||h.split('.').some(p=>p.startsWith('xn--'))||
    /\.(?:localhost|local|internal|lan|test|invalid|example|onion|home|arpa)$/.test(h)||
    /^(?:localhost|127\.|169\.254\.|10\.|192\.168\.)/.test(h)||
    ['bit.ly','tinyurl.com','t.co','goo.gl','is.gd','cutt.ly','rebrand.ly'].includes(h))return false;
  const path=decodeURIComponent(x.pathname);
  if(/\.(?:exe|msi|apk|bat|cmd|scr|ps1|dmg|js|vbs|jar|zip|rar)(?:$|\/)/i.test(path)||/[\x00-\x1f\x7f\\]/.test(path))return false;
  return true;
 }catch{return false}
}
