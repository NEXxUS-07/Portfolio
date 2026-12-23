// Skills, languages, awards and certificates
const reader = '/reading.html'

const item = (title, key, url, urlLabel) => ({ title, url, urlLabel, image: `${key}.webp`, imageMini: `${key}-mini.webp` })

export default [
    item('Programming', 'programming', `${reader}#skills`, 'All skills'),
    item('AI & Machine Learning', 'ai', `${reader}#skills`, 'All skills'),
    item('Web & App Development', 'web', `${reader}#skills`, 'All skills'),
    item('Security & Testing', 'security', `${reader}#skills`, 'All skills'),
    item('Databases', 'databases', `${reader}#skills`, 'All skills'),
    item('Tools', 'tools', `${reader}#skills`, 'All skills'),
    item('Languages', 'languages', `${reader}#skills`, 'All skills'),
    item('Certificate: Ethical Hacking with AI', 'certificate-hacking', `${reader}#awards`, 'Certificates'),
    item('Best Intern', 'certificate-intern', `${reader}#awards`, 'Certificates'),
    item('Certificate: UI/UX Design & HTML', 'certificate-uiux', `${reader}#awards`, 'Certificates'),
    item('Resume', 'resume', '/assets/Kaushik-DB.pdf', 'Open the PDF')
]
