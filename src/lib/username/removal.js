// Added 2026 by realfulvio: GDPR erasure request for an account found by a scan.

/**
 * Text of an erasure request (GDPR art. 17) for one account, in Italian or English, for the
 * account holder to send to the site. It asks the site to delete the account and the related
 * personal data, and to confirm within the one-month deadline of art. 12(3).
 * @param {{ site: string, username: string, url: string | null, lang: 'it' | 'en' }} options
 */
export function removalRequest({ site, username, url, lang }) {
	const where = url ? ` (${url})` : '';
	if (lang === 'it')
		return [
			`Oggetto: Richiesta di cancellazione dei dati personali (art. 17 GDPR) – account "${username}"`,
			'',
			`Spettabile ${site},`,
			'',
			`sono il titolare dell'account "${username}"${where} e, ai sensi dell'art. 17 del Regolamento (UE) 2016/679 (GDPR), chiedo la cancellazione dell'account e di tutti i dati personali a esso collegati, comprese le informazioni del profilo, i contenuti pubblicati e le copie conservate in archivi o cache accessibili al pubblico.`,
			'',
			"Chiedo inoltre, ai sensi dell'art. 19 GDPR, di comunicare la cancellazione agli eventuali destinatari a cui i dati sono stati trasmessi, e di confermarmi per iscritto l'avvenuta cancellazione entro un mese dal ricevimento di questa richiesta (art. 12, par. 3 GDPR).",
			'',
			"Sono disponibile a dimostrare la titolarità dell'account con le modalità che indicherete, purché proporzionate.",
			'',
			'In mancanza di riscontro mi riservo di proporre reclamo all’autorità di controllo competente (in Italia, il Garante per la protezione dei dati personali).',
			'',
			'Distinti saluti,',
			'[Nome e cognome]',
			'[Recapito]'
		].join('\n');
	return [
		`Subject: Erasure request under Article 17 GDPR – account "${username}"`,
		'',
		`Dear ${site} team,`,
		'',
		`I am the holder of the account "${username}"${where}. Under Article 17 of Regulation (EU) 2016/679 (GDPR) I request the erasure of this account and of all personal data linked to it, including profile information, published content and copies kept in publicly accessible archives or caches.`,
		'',
		'Under Article 19 GDPR, please also notify any recipients to whom the data was disclosed, and confirm the erasure to me in writing within one month of receiving this request (Article 12(3) GDPR).',
		'',
		'I can prove that I hold the account in any proportionate way you indicate.',
		'',
		'If I receive no answer, I may lodge a complaint with the competent supervisory authority.',
		'',
		'Kind regards,',
		'[Full name]',
		'[Contact]'
	].join('\n');
}
