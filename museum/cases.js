// Each entry describes a real project workflow. No network requests or model inference.
const paths=[
 [
 ['Classify','The app distinguishes a skin photo from a dermoscopy image on the device. The int8 ONNX classifier reached 99.9% photo-type accuracy. This score describes image routing, not diagnosis.'],
 ['Analyze','The dermoscopy ensemble combines EfficientNet, DINOv2, CLIP and PanDerm. A separate model covers 24 conditions in ordinary skin photos.'],
 ['Explain','Grad-CAM highlights influential regions. SHAP, probability ranges and an uncertainty check help explain the output for clinical review.'],
 ['Review','A clinician can review the patient history and reports, then discuss them with the care team through real-time messages.']
 ],
 [
 ['Capture','Choose a region of the page or capture the whole tab from the Chrome side panel.'],
 ['Edit','Reorder images on an A4 canvas, crop the view and annotate the part of the screen that shows the bug.'],
 ['Redact','Blur or hide sensitive areas before sharing the report. All changes stay inside the browser.'],
 ['Export','Choose PDF for a document, PNG for a single visual or HTML for a shareable report.']
 ],
 [
 ['Interfaces','The toolkit detects network interfaces so the monitoring session can use the intended network.'],
 ['Devices','ARP discovery identifies devices on the local network for an inventory of connected hosts.'],
 ['Traffic','Scapy supports packet analysis and DNS monitoring for inspecting traffic on an authorized network.']
 ],
 [
 ['Scope','The Python toolkit brings related assessment utilities into one place for ethical security testing.'],
 ['Discovery','Information gathering collects context about the authorized system before assessment.'],
 ['Assessment','Vulnerability scanning and penetration-testing utilities support review of potential web security issues.']
 ]
];
function enhanceCase(i,root){
 const steps=paths[i-1],block=document.createElement('div');
 block.className='workflow';
 block.innerHTML='<h3>How it works</h3><div class="steps">'+steps.map(([name])=>'<button>'+name+'</button>').join('')+'</div><p aria-live="polite"></p>';
 const buttons=[...block.querySelectorAll('button')];
 function select(k){
  buttons.forEach((btn,n)=>btn.setAttribute('aria-pressed',String(n===k)));
  block.querySelector('p').textContent=steps[k][1]
 }
 buttons.forEach((btn,k)=>btn.onclick=()=>select(k));select(0);
 root.querySelector('p').after(block);
 if(i===1){
  block.insertAdjacentHTML('beforebegin','<div class="results"><strong>Held-out dermoscopy results</strong><small>1,503 HAM10000 images</small><div>Balanced accuracy <b>77.4%</b></div><meter min="0" max="100" value="77.4" aria-label="Balanced accuracy"></meter><div>Melanoma recall <b>73.5%</b></div><meter min="0" max="100" value="73.5" aria-label="Melanoma recall"></meter></div>');
  const paragraphs=[...root.children].filter(e=>e.tagName==='P');
  if(typeof published!=="undefined"&&published || paragraphs.length<2)return;
  paragraphs[1].textContent='I audited performance across Fitzpatrick skin types and wrote 178 back-end tests and eight end-to-end tests with Playwright.';
  paragraphs[1].insertAdjacentHTML('beforebegin','<h3>Testing and fairness</h3>');
  paragraphs.at(-1).insertAdjacentHTML('beforebegin','<h3>Performance on phone photos</h3>')
 }
}
