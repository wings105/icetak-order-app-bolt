export const nameMenu='Boleh kak 😊 Untuk custom nama ada acrylic, printed dan Mirror Gold Artpaper. Nak tengok contoh yang mana ya?';
export const nameEnglish='Yes, we can add a name to acrylic, printed and Mirror Gold Artpaper toppers. Which samples would you like to see?';
export const namePrompt=(s:string)=>s===nameMenu||s===nameEnglish;
// Mirror gold is a finish shared by two products. Keep SKU keys and prices separate.
export const acrylic=/\b(?:acr[yie]lic|akrilik)\b/i;
export const artpaper=/\bart[\s-]*paper\b/i;
export const mirrorFinish=/\b(?:mirror[\s-]*gold|gold[\s-]*mirror|mirror)\b/i;
export const mirrorPaper=/^(?=[\s\S]*\bart[\s-]*paper\b)(?=[\s\S]*\b(?:mirror(?:gold)?|gold)\b)/i;
export const topperType='Nak topper acrylic, printed atau Mirror Gold Artpaper?';
export const topperEnglish='Would you like acrylic, printed or Mirror Gold Artpaper?';
export const materialQuestion=(en:boolean)=>en?'Would you like Acrylic Mirror Gold or Mirror Gold Artpaper?':'Nak Acrylic Mirror Gold atau Mirror Gold Artpaper ya?';
export const materialPrompt=(text:string)=>text===materialQuestion(false)||text===materialQuestion(true);
export const topperChoice=/^(?:acrylic|akrilik|acrilic|printed|art ?paper|(?:acrylic|akrilik|acrilic|art ?paper) mirror gold|mirror gold (?:acrylic|akrilik|acrilic|art ?paper)|mirror art ?paper|art ?paper gold)$/i;

// Resolve a short answer only after our own material menu. Printed toppers
// can also be paper, so other mentions of paper must not pick this product.
export const selectedPaper=(prompt:string,answer:string)=>
 (materialPrompt(prompt)||namePrompt(prompt)||prompt===topperType||prompt===topperEnglish)&&/^(?:art[ -]?paper)(?:[ .,!]|$)/i.test(answer)&&!/(?:glossy|printed|acrylic|akrilik)/i.test(answer);
