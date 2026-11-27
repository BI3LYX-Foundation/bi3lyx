const entries = [
  ["Accueil", "Home", "Home", "Inicio"],
  ["Activité", "Activity", "Attività", "Actividad"],
  ["Actualiser l’état", "Refresh status", "Aggiorna stato", "Actualizar estado"],
  ["Adresse du destinataire", "Recipient address", "Indirizzo del destinatario", "Dirección del destinatario"],
  ["Afficher la phrase de récupération", "Show recovery phrase", "Mostra frase di recupero", "Mostrar frase de recuperación"],
  ["Aucune transaction en attente.", "No pending transactions.", "Nessuna transazione in attesa.", "No hay transacciones pendientes."],
  ["Aucune transaction vérifiée pour le moment.", "No verified transactions yet.", "Nessuna transazione verificata per ora.", "Aún no hay transacciones verificadas."],
  ["Aucune transaction vérifiée.", "No verified transactions.", "Nessuna transazione verificata.", "No hay transacciones verificadas."],
  ["BI3LYX WALLET", "BI3LYX WALLET", "BI3LYX WALLET", "BI3LYX WALLET"],
  ["BIP44 — Legacy P2PKH (coin type proposé 20261109)", "BIP44 — Legacy P2PKH (proposed coin type 20261109)", "BIP44 — Legacy P2PKH (coin type proposto 20261109)", "BIP44 — Legacy P2PKH (coin type propuesto 20261109)"],
  ["BIP84 — SegWit natif (portefeuilles existants)", "BIP84 — Native SegWit (existing wallets)", "BIP84 — SegWit nativo (wallet esistenti)", "BIP84 — SegWit nativo (monederos existentes)"],
  ["Bienvenue sur BI3LYX Wallet", "Welcome to BI3LYX Wallet", "Benvenuto su BI3LYX Wallet", "Te damos la bienvenida a BI3LYX Wallet"],
  ["Checkpoints de filtres Regtest (JSON local uniquement)", "Regtest filter checkpoints (local JSON only)", "Checkpoint dei filtri Regtest (solo JSON locale)", "Puntos de control de filtros Regtest (solo JSON local)"],
  ["Chemin de dérivation de réception :", "Receive derivation path:", "Percorso di derivazione di ricezione:", "Ruta de derivación de recepción:"],
  ["Clés conservées sur cet appareil", "Keys stay on this device", "Le chiavi restano su questo dispositivo", "Las claves se guardan en este dispositivo"],
  ["Coin type Mainnet : 20261109 (proposition non officiellement attribuée).", "Mainnet coin type: 20261109 (proposed, not officially assigned).", "Coin type Mainnet: 20261109 (proposto, non assegnato ufficialmente).", "Coin type Mainnet: 20261109 (propuesto, no asignado oficialmente)."],
  ["Commencer", "Get started", "Inizia", "Comenzar"],
  ["Compte BIP44", "BIP44 account", "Account BIP44", "Cuenta BIP44"],
  ["Confirmées", "Confirmed", "Confermate", "Confirmadas"],
  ["Connecter et synchroniser", "Connect and sync", "Connetti e sincronizza", "Conectar y sincronizar"],
  ["Connexion indisponible", "Not connected", "Non connesso", "Sin conexión"],
  ["Copier l’adresse", "Copy address", "Copia indirizzo", "Copiar dirección"],
  ["Créer un portefeuille", "Create wallet", "Crea wallet", "Crear monedero"],
  ["Créer une sauvegarde chiffrée", "Create encrypted backup", "Crea backup crittografato", "Crear copia de seguridad cifrada"],
  ["Créez un portefeuille local ou restaurez-le à partir de votre phrase de récupération.", "Create a local wallet or restore one from your recovery phrase.", "Crea un wallet locale o ripristinalo dalla frase di recupero.", "Crea un monedero local o restáuralo con tu frase de recuperación."],
  ["Déconnecté", "Disconnected", "Disconnesso", "Desconectado"],
  ["Dérivation du portefeuille", "Wallet derivation", "Derivazione del wallet", "Derivación del monedero"],
  ["Détails avancés du portefeuille", "Advanced wallet details", "Dettagli avanzati del wallet", "Detalles avanzados del monedero"],
  ["En attente", "Pending", "In attesa", "Pendiente"],
  ["En-têtes :", "Headers:", "Intestazioni:", "Encabezados:"],
  ["Envoyer", "Send", "Invia", "Enviar"],
  ["Envoyer des BI3", "Send BI3", "Invia BI3", "Enviar BI3"],
  ["État du réseau", "Network status", "Stato della rete", "Estado de la red"],
  ["Filtres vérifiés :", "Verified filters:", "Filtri verificati:", "Filtros verificados:"],
  ["Frais réseau (sat/vB)", "Network fee (sat/vB)", "Commissione di rete (sat/vB)", "Tarifa de red (sat/vB)"],
  ["HISTORIQUE", "HISTORY", "CRONOLOGIA", "HISTORIAL"],
  ["La phrase n’est pas affichée. Elle n’est jamais envoyée à un serveur.", "The phrase is hidden. It is never sent to a server.", "La frase è nascosta. Non viene mai inviata a un server.", "La frase está oculta. Nunca se envía a un servidor."],
  ["La synchronisation et les informations techniques sont regroupées ici.", "Sync and technical information are grouped here.", "La sincronizzazione e le informazioni tecniche sono raccolte qui.", "La sincronización y la información técnica se agrupan aquí."],
  ["Le client léger vérifie les données avec les protections disponibles, mais ne constitue pas un nœud complet de consensus.", "The light client verifies data using available protections, but is not a full consensus node.", "Il client leggero verifica i dati con le protezioni disponibili, ma non è un nodo completo di consenso.", "El cliente ligero verifica los datos con las protecciones disponibles, pero no es un nodo de consenso completo."],
  ["Le code QR sera disponible après la création du portefeuille.", "The QR code will be available after wallet creation.", "Il codice QR sarà disponibile dopo la creazione del wallet.", "El código QR estará disponible después de crear el monedero."],
  ["Le fichier est chiffré avant son enregistrement. Utilisez un mot de passe robuste d’au moins 12 caractères.", "The file is encrypted before it is saved. Use a strong password of at least 12 characters.", "Il file viene crittografato prima del salvataggio. Usa una password robusta di almeno 12 caratteri.", "El archivo se cifra antes de guardarlo. Usa una contraseña segura de al menos 12 caracteres."],
  ["Le solde confirmé reste masqué tant que le scan n’est pas authentifié jusqu’au sommet de chaîne.", "The confirmed balance stays hidden until the scan is authenticated through the chain tip.", "Il saldo confermato resta nascosto finché la scansione non è autenticata fino alla punta della catena.", "El saldo confirmado permanece oculto hasta que el análisis esté autenticado hasta la punta de la cadena."],
  ["Les confirmations affichées proviennent des données vérifiées.", "Displayed confirmations come from verified data.", "Le conferme mostrate provengono da dati verificati.", "Las confirmaciones mostradas proceden de datos verificados."],
  ["Les frais sont calculés localement. Ils ne sont affichés qu’avant votre confirmation.", "Fees are calculated locally and shown only before you confirm.", "Le commissioni sono calcolate localmente e mostrate solo prima della conferma.", "Las tarifas se calculan localmente y solo se muestran antes de confirmar."],
  ["Les pairs et les checkpoints sont configurés par l’utilisateur. Les étiquettes d’opérateur ne prouvent pas leur indépendance. Les checkpoints Mainnet non authentifiés ne sont jamais acceptés.", "Peers and checkpoints are configured by the user. Operator labels do not prove independence. Unauthenticated Mainnet checkpoints are never accepted.", "Peer e checkpoint sono configurati dall’utente. Le etichette degli operatori non ne dimostrano l’indipendenza. I checkpoint Mainnet non autenticati non vengono mai accettati.", "El usuario configura los pares y puntos de control. Las etiquetas de operador no prueban su independencia. Nunca se aceptan puntos de control Mainnet no autenticados."],
  ["Les soldes de ce prototype ne remplacent pas la validation d’un nœud complet.", "Balances in this prototype do not replace full-node validation.", "I saldi di questo prototipo non sostituiscono la verifica di un nodo completo.", "Los saldos de este prototipo no sustituyen la validación de un nodo completo."],
  ["Logiciel expérimental", "Experimental software", "Software sperimentale", "Software experimental"],
  ["L’envoi est autorisé seulement lorsque les données du portefeuille sont vérifiées jusqu’au sommet de chaîne.", "Sending is enabled only when wallet data is verified through the chain tip.", "L’invio è consentito solo quando i dati del wallet sono verificati fino alla punta della catena.", "El envío solo se permite cuando los datos del monedero están verificados hasta la punta de la cadena."],
  ["Mainnet expérimental", "Experimental Mainnet", "Mainnet sperimentale", "Mainnet experimental"],
  ["Mainnet — expérimental, ne pas financer", "Mainnet — experimental, do not fund", "Mainnet — sperimentale, non depositare fondi", "Mainnet — experimental, no depositar fondos"],
  ["Masquer la phrase", "Hide phrase", "Nascondi frase", "Ocultar frase"],
  ["Mon QR code", "My QR code", "Il mio codice QR", "Mi código QR"],
  ["Montant (BI3)", "Amount (BI3)", "Importo (BI3)", "Importe (BI3)"],
  ["Mot de passe de l’état de synchronisation chiffré", "Encrypted sync-state password", "Password dello stato di sincronizzazione crittografato", "Contraseña del estado de sincronización cifrado"],
  ["Mot de passe de sauvegarde", "Backup password", "Password del backup", "Contraseña de la copia de seguridad"],
  ["NOUVEAU PORTEFEUILLE", "NEW WALLET", "NUOVO WALLET", "NUEVO MONEDERO"],
  ["Ne déposez pas de fonds réels. La synchronisation Mainnet reste limitée aux données authentifiées disponibles.", "Do not deposit real funds. Mainnet sync remains limited to available authenticated data.", "Non depositare fondi reali. La sincronizzazione Mainnet resta limitata ai dati autenticati disponibili.", "No deposites fondos reales. La sincronización Mainnet sigue limitada a los datos autenticados disponibles."],
  ["Ne l’utilisez pas avec des fonds réels. Les checkpoints Mainnet authentifiés et la validation complète restent nécessaires.", "Do not use it with real funds. Authenticated Mainnet checkpoints and full validation are still required.", "Non usarlo con fondi reali. Sono ancora necessari checkpoint Mainnet autenticati e una verifica completa.", "No lo uses con fondos reales. Siguen siendo necesarios puntos de control Mainnet autenticados y una validación completa."],
  ["Non prêt pour Mainnet", "Not ready for Mainnet", "Non pronto per Mainnet", "No está listo para Mainnet"],
  ["PAIEMENT", "PAYMENT", "PAGAMENTO", "PAGO"],
  ["PRÉFÉRENCES", "PREFERENCES", "PREFERENZE", "PREFERENCIAS"],
  ["Pairs BI3LYX (host:port|identifiant, un par ligne)", "BI3LYX peers (host:port|id, one per line)", "Peer BI3LYX (host:port|id, uno per riga)", "Pares BI3LYX (host:puerto|id, uno por línea)"],
  ["Pairs connectés :", "Connected peers:", "Peer connessi:", "Pares conectados:"],
  ["Paramètres", "Settings", "Impostazioni", "Ajustes"],
  ["Paramètres avancés", "Advanced settings", "Impostazioni avanzate", "Ajustes avanzados"],
  ["Partagez votre adresse avec la personne qui vous envoie des fonds.", "Share your address with the person sending you funds.", "Condividi il tuo indirizzo con chi ti invia fondi.", "Comparte tu dirección con quien te envía fondos."],
  ["Phrase de récupération", "Recovery phrase", "Frase di recupero", "Frase de recuperación"],
  ["Phrase de récupération de 24 mots", "24-word recovery phrase", "Frase di recupero di 24 parole", "Frase de recuperación de 24 palabras"],
  ["Phrase secrète BIP39 facultative", "Optional BIP39 passphrase", "Passphrase BIP39 facoltativa", "Frase de contraseña BIP39 opcional"],
  ["Plus", "More", "Altro", "Más"],
  ["Pour restaurer une phrase existante, choisissez exactement le format et le compte utilisés auparavant.", "When restoring an existing phrase, select the exact format and account used before.", "Per ripristinare una frase esistente, seleziona esattamente il formato e l’account usati in precedenza.", "Para restaurar una frase existente, selecciona exactamente el formato y la cuenta utilizados anteriormente."],
  ["Quiconque possède ces mots peut contrôler le portefeuille.", "Anyone with these words can control the wallet.", "Chiunque possieda queste parole può controllare il wallet.", "Quien tenga estas palabras puede controlar el monedero."],
  ["RECEVOIR", "RECEIVE", "RICEVI", "RECIBIR"],
  ["Recevoir", "Receive", "Ricevi", "Recibir"],
  ["Recevoir des BI3", "Receive BI3", "Ricevi BI3", "Recibir BI3"],
  ["Regtest", "Regtest", "Regtest", "Regtest"],
  ["Regtest — essais uniquement", "Regtest — testing only", "Regtest — solo test", "Regtest — solo pruebas"],
  ["Restaurer", "Restore", "Ripristina", "Restaurar"],
  ["Restaurer avec ma phrase", "Restore with my phrase", "Ripristina con la mia frase", "Restaurar con mi frase"],
  ["Restaurer cette sauvegarde", "Restore this backup", "Ripristina questo backup", "Restaurar esta copia de seguridad"],
  ["Restaurer la sauvegarde sélectionnée", "Restore selected backup", "Ripristina il backup selezionato", "Restaurar la copia seleccionada"],
  ["Restaurer une sauvegarde chiffrée", "Restore an encrypted backup", "Ripristina un backup crittografato", "Restaurar una copia cifrada"],
  ["Réseau", "Network", "Rete", "Red"],
  ["Réseau du portefeuille", "Wallet network", "Rete del wallet", "Red del monedero"],
  ["Réseau et dérivation (à vérifier pour restaurer une phrase)", "Network and derivation (check before restoring a phrase)", "Rete e derivazione (verifica prima di ripristinare una frase)", "Red y derivación (compruébalas antes de restaurar una frase)"],
  ["Réseau sélectionné lors de la création/restauration", "Network selected during creation/restoration", "Rete selezionata durante la creazione/il ripristino", "Red seleccionada al crear/restaurar"],
  ["SYNCHRONISATION", "SYNCHRONIZATION", "SINCRONIZZAZIONE", "SINCRONIZACIÓN"],
  ["Sauvegarde chiffrée", "Encrypted backup", "Backup crittografato", "Copia de seguridad cifrada"],
  ["Sauvegarde chiffrée sur cet appareil", "Encrypted backup on this device", "Backup crittografato su questo dispositivo", "Copia cifrada en este dispositivo"],
  ["Sauvegardes sur cet appareil", "Backups on this device", "Backup su questo dispositivo", "Copias de seguridad en este dispositivo"],
  ["Scan :", "Scan:", "Scansione:", "Análisis:"],
  ["Secret important", "Important secret", "Segreto importante", "Secreto importante"],
  ["Seules les opérations réellement observées et vérifiées sont présentées comme confirmées.", "Only transactions actually observed and verified are shown as confirmed.", "Solo le operazioni effettivamente osservate e verificate sono indicate come confermate.", "Solo las operaciones observadas y verificadas se muestran como confirmadas."],
  ["Solde confirmé", "Confirmed balance", "Saldo confermato", "Saldo confirmado"],
  ["Solde en cours de vérification", "Balance being verified", "Saldo in fase di verifica", "Saldo en proceso de verificación"],
  ["Solde non confirmé indisponible", "Unconfirmed balance unavailable", "Saldo non confermato non disponibile", "Saldo no confirmado no disponible"],
  ["Sécurité", "Security", "Sicurezza", "Seguridad"],
  ["Sécurité et sauvegarde", "Security and backup", "Sicurezza e backup", "Seguridad y copia de seguridad"],
  ["Tout afficher", "View all", "Mostra tutto", "Ver todo"],
  ["Transactions", "Transactions", "Transazioni", "Transacciones"],
  ["Transactions récentes", "Recent transactions", "Transazioni recenti", "Transacciones recientes"],
  ["Un portefeuille léger expérimental avec clés locales.", "An experimental light wallet with locally stored keys.", "Un wallet leggero sperimentale con chiavi locali.", "Un monedero ligero experimental con claves locales."],
  ["Une phrase de récupération de 24 mots sera affichée une seule fois. Notez-la et gardez-la hors ligne.", "A 24-word recovery phrase will be shown once. Write it down and keep it offline.", "Una frase di recupero di 24 parole verrà mostrata una sola volta. Annotala e conservala offline.", "La frase de recuperación de 24 palabras se mostrará una sola vez. Anótala y guárdala sin conexión."],
  ["Une phrase secrète différente crée un portefeuille différent. Elle n’est jamais transmise.", "A different passphrase creates a different wallet. It is never transmitted.", "Una passphrase diversa crea un wallet diverso. Non viene mai trasmessa.", "Una frase de contraseña distinta crea un monedero diferente. Nunca se transmite."],
  ["VOTRE ACTIVITÉ", "YOUR ACTIVITY", "LA TUA ATTIVITÀ", "TU ACTIVIDAD"],
  ["VOTRE PORTEFEUILLE BI3", "YOUR BI3 WALLET", "IL TUO WALLET BI3", "TU MONEDERO BI3"],
  ["VOUS AVEZ DÉJÀ UN PORTEFEUILLE ?", "ALREADY HAVE A WALLET?", "HAI GIÀ UN WALLET?", "¿YA TIENES UN MONEDERO?"],
  ["Vos clés sont dérivées et utilisées localement. La phrase de récupération ne doit jamais être partagée.", "Your keys are derived and used locally. Never share your recovery phrase.", "Le tue chiavi vengono derivate e usate localmente. Non condividere mai la frase di recupero.", "Tus claves se derivan y utilizan localmente. Nunca compartas tu frase de recuperación."],
  ["Votre adresse BI3LYX", "Your BI3LYX address", "Il tuo indirizzo BI3LYX", "Tu dirección BI3LYX"],
  ["Votre portefeuille", "Your wallet", "Il tuo wallet", "Tu monedero"],
  ["Votre portefeuille BI3, simple, sécurisé et privé.", "Your BI3 wallet: simple, secure, and private.", "Il tuo wallet BI3: semplice, sicuro e privato.", "Tu monedero BI3: sencillo, seguro y privado."],
  ["Votre portefeuille, en toute simplicité.", "Your wallet, made simple.", "Il tuo wallet, in tutta semplicità.", "Tu monedero, sin complicaciones."],
  ["Vérifier et continuer", "Review and continue", "Verifica e continua", "Revisar y continuar"],
  ["Vérifiez les détails. La signature reste sur votre appareil.", "Review the details. Signing stays on your device.", "Verifica i dettagli. La firma resta sul tuo dispositivo.", "Revisa los detalles. La firma permanece en tu dispositivo."],
  ["Vérifiez toujours l’adresse avant de la partager. La réception dépend de la confirmation par le réseau.", "Always verify the address before sharing it. Receipt depends on network confirmation.", "Verifica sempre l’indirizzo prima di condividerlo. La ricezione dipende dalla conferma della rete.", "Verifica siempre la dirección antes de compartirla. La recepción depende de la confirmación de la red."],
  ["WALLET", "WALLET", "WALLET", "WALLET"],
  ["ou", "or", "oppure", "o"],
  ["À propos", "About", "Informazioni", "Acerca de"],
  ["—", "—", "—", "—"],
  ["Navigation principale", "Main navigation", "Navigazione principale", "Navegación principal"],
  ["BI3LYX Wallet, accueil", "BI3LYX Wallet, home", "BI3LYX Wallet, home", "BI3LYX Wallet, inicio"],
  ["Ouvrir le menu", "Open menu", "Apri menu", "Abrir menú"],
  ["BI3LYX Wallet", "BI3LYX Wallet", "BI3LYX Wallet", "BI3LYX Wallet"],
  ["Paramètres", "Settings", "Impostazioni", "Ajustes"],
  ["Navigation mobile", "Mobile navigation", "Navigazione mobile", "Navegación móvil"],
  ["Saisissez vos 24 mots", "Enter your 24 words", "Inserisci le tue 24 parole", "Introduce tus 24 palabras"],
  ["Adresse BI3LYX", "BI3LYX address", "Indirizzo BI3LYX", "Dirección BI3LYX"],
  ["0,00", "0.00", "0,00", "0,00"],
  ["hôte:port|opérateur-a\nhôte:port|opérateur-b", "host:port|operator-a\nhost:port|operator-b", "host:port|operatore-a\nhost:port|operatore-b", "host:puerto|operador-a\nhost:puerto|operador-b"],
  ["Configurez les pairs du portefeuille et l’état chiffré avant la synchronisation", "Configure wallet peers and encrypted state before synchronizing", "Configura i peer del wallet e lo stato crittografato prima di sincronizzare", "Configura los pares del monedero y el estado cifrado antes de sincronizar", "Configure wallet peers and encrypted state before synchronizing"],
  ["Impossible de déchiffrer la sauvegarde ; mot de passe ou données invalides", "Unable to decrypt wallet backup; password or data is invalid", "Impossibile decifrare il backup del wallet; password o dati non validi", "No se pudo descifrar la copia del monedero; contraseña o datos no válidos", "Unable to decrypt wallet backup; password or data is invalid"],
  ["Le réseau de la sauvegarde ne correspond pas au réseau sélectionné", "The encrypted backup network does not match the selected network", "La rete del backup crittografato non corrisponde a quella selezionata", "La red de la copia cifrada no coincide con la red seleccionada", "Encrypted wallet backup network does not match the restore target"],
  ["Le fichier de sauvegarde a changé, n’est pas régulier ou ses permissions ne sont pas sûres", "The backup file changed, is not a regular file, or has unsafe permissions", "Il file di backup è cambiato, non è regolare o ha permessi non sicuri", "El archivo de copia cambió, no es normal o tiene permisos inseguros", "Backup file changed, is not regular, or has unsafe permissions"],
  ["La sauvegarde doit être un fichier normal de taille limitée", "The backup must be a regular file within the size limit", "Il backup deve essere un file regolare entro il limite di dimensione", "La copia debe ser un archivo normal dentro del límite de tamaño", "Backup path must be a regular, bounded-size file"],
  ["Sauvegarde chiffrée invalide", "Invalid encrypted wallet backup", "Backup del wallet non valido", "Copia cifrada del monedero no válida", "Invalid encrypted wallet backup"],
  ["Format de sauvegarde chiffrée non pris en charge", "Unsupported encrypted wallet backup format", "Formato di backup del wallet non supportato", "Formato de copia cifrada no compatible", "Unsupported encrypted wallet backup format"],
  ["Saisissez le mot de passe de la sauvegarde chiffrée.", "Enter the encrypted backup password.", "Inserisci la password del backup crittografato.", "Introduce la contraseña de la copia cifrada."],
  ["Utilisez un mot de passe d’au moins 12 caractères.", "Use a password of at least 12 characters.", "Usa una password di almeno 12 caratteri.", "Usa una contraseña de al menos 12 caracteres."],
  ["Choisissez une sauvegarde à restaurer.", "Choose a wallet backup to restore.", "Seleziona un backup del wallet da ripristinare.", "Selecciona una copia del monedero para restaurar."],
  ["Remplacer le portefeuille actuellement ouvert dans cette application de test ?", "Replace the wallet currently open in this test app?", "Sostituire il wallet attualmente aperto in questa app di test?", "¿Reemplazar el monedero abierto actualmente en esta aplicación de prueba?"],
  ["Seule la session en mémoire sera remplacée. Les portefeuilles et fichiers de sauvegarde enregistrés ne seront pas modifiés.", "This only replaces the in-memory session. Saved wallets and backup files are not changed.", "Verrà sostituita solo la sessione in memoria. I wallet salvati e i file di backup non verranno modificati.", "Esto solo reemplaza la sesión en memoria. No se modificarán los monederos guardados ni las copias de seguridad."],
  ["Remplacer le portefeuille", "Replace wallet", "Sostituisci wallet", "Reemplazar monedero"],
  ["Annuler", "Cancel", "Annulla", "Cancelar"],
  ["Restaurer une sauvegarde BI3LYX", "Restore wallet backup", "Ripristina backup del wallet", "Restaurar copia del monedero"],
  ["Sauvegarde chiffrée du portefeuille BI3LYX", "Encrypted BI3LYX wallet backup", "Backup crittografato del wallet BI3LYX", "Copia cifrada del monedero BI3LYX"],
  ["Sync configuration is required: configure at least two distinct peers and an encrypted state password in Settings.", "Sync configuration is required: configure at least two distinct peers and an encrypted state password in Settings.", "È necessaria la configurazione della sincronizzazione: imposta almeno due peer distinti e una password per lo stato crittografato in Impostazioni.", "Se requiere configurar la sincronización: define al menos dos pares distintos y una contraseña para el estado cifrado en Ajustes."],
  ["Langue", "Language", "Lingua", "Idioma"],
  ["Compte", "Account", "Account", "Cuenta"],
  ["activité détectée", "activity detected", "attività rilevata", "actividad detectada"],
  ["Bloc", "Block", "Blocco", "Bloque"],
  ["Bloc non vérifié", "Unverified block", "Blocco non verificato", "Bloque no verificado"],
  ["Réception", "Received", "Ricezione", "Recepción"],
  ["Envoi", "Sent", "Invio", "Envío"],
  ["Transaction", "Transaction", "Transazione", "Transacción"],
  ["Transaction en attente", "Pending transaction", "Transazione in attesa", "Transacción pendiente"],
  ["Réessayer", "Retry", "Riprova", "Reintentar"],
  ["Transactions non confirmées non disponibles", "Unconfirmed transactions unavailable", "Transazioni non confermate non disponibili", "Transacciones no confirmadas no disponibles"],
  ["Solde non vérifié", "Unverified balance", "Saldo non verificato", "Saldo no verificado"],
  ["Synchronisation en cours", "Synchronizing", "Sincronizzazione in corso", "Sincronizando"],
  ["Synchronisé", "Synchronized", "Sincronizzato", "Sincronizado"],
  ["Confirmation en cours de vérification", "Confirmation being verified", "Conferma in fase di verifica", "Confirmación en proceso de verificación"],
  ["Confirmée · {n} confirmation", "Confirmed · {n} confirmation", "Confermata · {n} conferma", "Confirmada · {n} confirmación"],
  ["Confirmée · {n} confirmations", "Confirmed · {n} confirmations", "Confermata · {n} conferme", "Confirmada · {n} confirmaciones"],
  ["En attente de diffusion", "Awaiting broadcast", "In attesa di diffusione", "Pendiente de difusión"],
  ["En attente de confirmation", "Awaiting confirmation", "In attesa di conferma", "Pendiente de confirmación"],
  ["Copie indisponible sur cet appareil.", "Copy is unavailable on this device.", "Copia non disponibile su questo dispositivo.", "La copia no está disponible en este dispositivo."],
  ["Portefeuille créé. Notez votre phrase de récupération hors ligne.", "Wallet created. Write down your recovery phrase and keep it offline.", "Wallet creato. Annota la frase di recupero e conservala offline.", "Monedero creado. Anota tu frase de recuperación y guárdala sin conexión."],
  ["La phrase n’est pas conservée dans l’interface après une restauration.", "The phrase is not kept in the interface after restoration.", "La frase non viene conservata nell’interfaccia dopo il ripristino.", "La frase no se conserva en la interfaz después de restaurarla."],
  ["Configurez au moins deux pairs dans les paramètres avancés.", "Configure at least two peers in Advanced Settings.", "Configura almeno due peer nelle Impostazioni avanzate.", "Configura al menos dos pares en Ajustes avanzados."],
  ["Chaque pair doit utiliser le format host:port|identifiant.", "Each peer must use the host:port|id format.", "Ogni peer deve usare il formato host:port|id.", "Cada par debe usar el formato host:puerto|id."],
  ["Les adresses des pairs doivent être distinctes.", "Peer endpoints must be unique.", "Gli indirizzi dei peer devono essere distinti.", "Las direcciones de los pares deben ser distintas."],
  ["Les checkpoints Regtest doivent être au format JSON valide.", "Regtest checkpoints must be valid JSON.", "I checkpoint Regtest devono essere JSON valido.", "Los puntos de control Regtest deben ser JSON válido."],
  ["Les checkpoints Regtest doivent former une liste.", "Regtest checkpoints must be a list.", "I checkpoint Regtest devono formare un elenco.", "Los puntos de control Regtest deben formar una lista."],
  ["Saisissez un montant BI3 positif avec au plus 8 décimales.", "Enter a positive BI3 amount with up to 8 decimal places.", "Inserisci un importo BI3 positivo con al massimo 8 decimali.", "Introduce un importe BI3 positivo con hasta 8 decimales."],
  ["Le montant doit être supérieur à zéro.", "Amount must be greater than zero.", "L’importo deve essere maggiore di zero.", "El importe debe ser mayor que cero."],
  ["Utilisez au moins 12 caractères pour le mot de passe.", "Use at least 12 characters for the password.", "Usa almeno 12 caratteri per la password.", "Usa al menos 12 caracteres para la contraseña."],
  ["Sauvegarde chiffrée enregistrée. Restaurez-la une fois pour en vérifier l’accès.", "Encrypted backup saved. Restore it once to verify that it can be opened.", "Backup crittografato salvato. Ripristinalo una volta per verificarne l’accesso.", "Copia cifrada guardada. Restáurala una vez para comprobar que se puede abrir."],
  ["Enregistrement annulé.", "Save canceled.", "Salvataggio annullato.", "Guardado cancelado."],
  ["Choisissez une sauvegarde sur cet appareil.", "Choose a backup on this device.", "Seleziona un backup su questo dispositivo.", "Elige una copia de seguridad en este dispositivo."],
  ["Aucune sauvegarde disponible sur cet appareil.", "No backup is available on this device.", "Nessun backup disponibile su questo dispositivo.", "No hay copias de seguridad disponibles en este dispositivo."],
  ["Transaction annulée. Aucune signature n’a été créée.", "Transaction canceled. No signature was created.", "Transazione annullata. Non è stata creata alcuna firma.", "Transacción cancelada. No se creó ninguna firma."],
  ["Transaction transmise à {n} pair(s). Son acceptation et sa confirmation restent à vérifier.", "Transaction sent to {n} peer(s). Acceptance and confirmation still need to be verified.", "Transazione inviata a {n} peer. Accettazione e conferma devono ancora essere verificate.", "Transacción enviada a {n} pares. Aún hay que verificar su aceptación y confirmación."],
  ["Vérifiez le destinataire, le montant et les frais avant la signature locale.", "Review the recipient, amount, and fee before local signing.", "Controlla destinatario, importo e commissione prima della firma locale.", "Revisa el destinatario, el importe y la tarifa antes de firmar localmente."],
  ["Confirmer une transaction BI3LYX", "Confirm BI3LYX transaction", "Conferma transazione BI3LYX", "Confirmar transacción BI3LYX"],
  ["Signer et diffuser", "Sign and broadcast", "Firma e trasmetti", "Firmar y difundir"],
  ["Code QR de votre adresse BI3LYX", "QR code for your BI3LYX address", "Codice QR del tuo indirizzo BI3LYX", "Código QR de tu dirección BI3LYX"],
  ["Solde du portefeuille", "Wallet balance", "Saldo del wallet", "Saldo del monedero"],
  ["L’opération a échoué.", "The operation failed.", "Operazione non riuscita.", "La operación ha fallado."],
  ["BI3 non confirmés", "unconfirmed BI3", "BI3 non confermati", "BI3 no confirmados"],
  ["Les données sont vérifiées jusqu’au sommet de chaîne. Vous pourrez revoir le destinataire, le montant et les frais avant signature.", "Data is verified through the chain tip. You can review the recipient, amount, and fee before signing.", "I dati sono verificati fino alla punta della catena. Potrai controllare destinatario, importo e commissione prima della firma.", "Los datos están verificados hasta la punta de la cadena. Podrás revisar el destinatario, el importe y la tarifa antes de firmar."],
  ["L’envoi est bloqué tant que les données ne sont pas vérifiées jusqu’au sommet de chaîne.", "Sending is blocked until data is verified through the chain tip.", "L’invio è bloccato finché i dati non sono verificati fino alla punta della catena.", "El envío está bloqueado hasta que los datos estén verificados hasta la punta de la cadena."],
  ["La synchronisation est configurée. Actualisez uniquement pour démarrer ou poursuivre une vérification réelle.", "Sync is configured. Refresh only to start or continue a real verification.", "La sincronizzazione è configurata. Aggiorna solo per avviare o continuare una verifica reale.", "La sincronización está configurada. Actualiza solo para iniciar o continuar una verificación real."],
  ["Configurez au moins deux pairs distincts et un mot de passe d’état chiffré dans les paramètres avancés avant de synchroniser.", "Configure at least two distinct peers and an encrypted-state password in Advanced Settings before syncing.", "Configura almeno due peer distinti e una password per lo stato crittografato nelle Impostazioni avanzate prima di sincronizzare.", "Configura al menos dos pares distintos y una contraseña para el estado cifrado en Ajustes avanzados antes de sincronizar."],
  ["Transaction transmise à {n} pair(s). Son acceptation et sa confirmation restent à vérifier.", "Transaction sent to {n} peer(s). Acceptance and confirmation still need to be verified.", "Transazione inviata a {n} peer. Accettazione e conferma devono ancora essere verificate.", "Transacción enviada a {n} pares. Aún hay que verificar su aceptación y confirmación."],
  ["Adresse copiée.", "Address copied.", "Indirizzo copiato.", "Dirección copiada."],
  ["BI3LYX ÉMERAUDE PREMIUM", "BI3LYX EMERALD PREMIUM", "BI3LYX SMERALDO PREMIUM", "BI3LYX ESMERALDA PREMIUM"],
  ["PROTECTION LOCALE", "LOCAL PROTECTION", "PROTEZIONE LOCALE", "PROTECCIÓN LOCAL"],
  ["24 mots — gardez-les hors ligne, à l’abri des regards.", "24 words — keep them offline and out of sight.", "24 parole — conservale offline e al sicuro da sguardi indiscreti.", "24 palabras — guárdalas sin conexión y fuera de la vista."],
  ["La sauvegarde contient son réseau et sa dérivation BIP44/BIP84. Le réseau sélectionné doit correspondre.", "The backup contains its network and BIP44/BIP84 derivation. The selected network must match.", "Il backup contiene la propria rete e derivazione BIP44/BIP84. La rete selezionata deve corrispondere.", "La copia contiene su red y derivación BIP44/BIP84. La red seleccionada debe coincidir."],
  ["Phrase BIP39 invalide ou somme de contrôle incorrecte", "Invalid BIP39 mnemonic or checksum", "Frase BIP39 non valida o checksum errato", "Frase BIP39 no válida o suma de comprobación incorrecta", "Invalid BIP39 mnemonic or checksum"],
  ["Choisissez Mainnet ou Regtest", "Choose Mainnet or Regtest", "Scegli Mainnet o Regtest", "Elige Mainnet o Regtest"],
  ["Le portefeuille BI3LYX nécessite une phrase BIP39 de 24 mots", "BI3LYX wallets require a 24-word BIP39 phrase", "I wallet BI3LYX richiedono una frase BIP39 di 24 parole", "Los monederos BI3LYX requieren una frase BIP39 de 24 palabras"],
  ["Regtest nécessite un checkpoint Genesis et un checkpoint local de test ultérieur", "Regtest sync requires a Genesis checkpoint and a later local test checkpoint", "Regtest richiede un checkpoint Genesis e un successivo checkpoint locale di test", "Regtest requiere un punto de control Genesis y otro punto de control local de prueba posterior"],
  ["Les checkpoints Mainnet sont des ancres de confiance compilées et ne peuvent pas être remplacés depuis l’interface", "Mainnet checkpoints are compiled trust anchors and cannot be overridden by the UI", "I checkpoint Mainnet sono ancore di fiducia compilate e non possono essere sostituiti dall’interfaccia", "Los puntos de control Mainnet son anclas de confianza compiladas y no se pueden reemplazar desde la interfaz"],
  ["Configurez au moins deux pairs BI3LYX distincts", "At least two explicitly configured BI3LYX peers are required", "Sono necessari almeno due peer BI3LYX distinti configurati esplicitamente", "Se requieren al menos dos pares BI3LYX distintos configurados explícitamente"],
  ["Configurez deux identifiants d’opérateur distincts pour vérifier le quorum", "Filter verification requires two distinct configured peer operator IDs", "La verifica dei filtri richiede due ID operatore peer distinti configurati", "La verificación de filtros requiere dos identificadores de operador de pares distintos"],
  ["Un chemin d’état local chiffré et un mot de passe d’au moins 12 caractères sont requis", "An encrypted local-state path and password of at least 12 characters are required", "Sono necessari un percorso locale dello stato crittografato e una password di almeno 12 caratteri", "Se requiere una ruta local del estado cifrado y una contraseña de al menos 12 caracteres"],
  ["La synchronisation du portefeuille est déjà configurée", "Wallet synchronization is already configured", "La sincronizzazione del wallet è già configurata", "La sincronización del monedero ya está configurada"],
  ["La sauvegarde ne contient pas de portefeuille BI3LYX pris en charge", "Encrypted backup does not contain a supported BI3LYX wallet", "Il backup crittografato non contiene un wallet BI3LYX supportato", "La copia cifrada no contiene un monedero BI3LYX compatible"],
  ["Synchronisez le portefeuille avant de préparer une transaction", "Synchronize the wallet before preparing a transaction", "Sincronizza il wallet prima di preparare una transazione", "Sincroniza el monedero antes de preparar una transacción"],
  ["Les données du portefeuille ne sont pas vérifiées jusqu’au sommet de chaîne actif", "Wallet data is not verified through the active chain tip", "I dati del wallet non sono verificati fino alla punta attiva della catena", "Los datos del monedero no están verificados hasta la punta activa de la cadena"],
  ["Au moins deux pairs doivent être configurés dans les paramètres avancés", "At least two peer endpoints must be configured", "Devono essere configurati almeno due peer nelle impostazioni avanzate", "Deben configurarse al menos dos pares en los ajustes avanzados"],
];

const locales = Object.freeze({ en: 0, it: 1, es: 2 });
const catalog = new Map(entries.map(([source, ...values]) => [source, values]));
const reverseCatalog = new Map();
for (const [source, ...values] of entries) {
  const aliases = values.length === 4 ? values.slice(3) : [];
  const translations = catalog.get(source);
  for (const translated of [...translations, ...aliases]) reverseCatalog.set(translated, source);
}

export function isSupportedLocale(locale) {
  return locale === "fr" || Object.hasOwn(locales, locale);
}

export function translate(message, locale = "en") {
  const canonical = catalog.has(message) ? message : reverseCatalog.get(message);
  if (!canonical) return message;
  if (locale === "fr") return canonical;
  const values = catalog.get(canonical);
  return values[locales[isSupportedLocale(locale) && locale !== "fr" ? locale : "en"]];
}

export function createLocalizer(document, storage, onChange = () => {}) {
  const savedLocale = storage.getItem("bi3lyx-language");
  let locale = isSupportedLocale(savedLocale) ? savedLocale : "en";
  const translateForLocale = (message) => translate(message, locale);

  function apply() {
    document.documentElement.lang = locale;
    const walker = document.createTreeWalker(document.body, document.defaultView.NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const original = node.nodeValue;
      const trimmed = original.trim();
      if (!trimmed) continue;
      const translated = translateForLocale(trimmed);
      if (translated !== trimmed) {
        const leading = original.match(/^\s*/u)?.[0] ?? "";
        const trailing = original.match(/\s*$/u)?.[0] ?? "";
        node.nodeValue = `${leading}${translated}${trailing}`;
      }
    }
    for (const element of document.querySelectorAll("[placeholder], [aria-label], [title], [alt]")) {
      for (const attribute of ["placeholder", "aria-label", "title", "alt"]) {
        const value = element.getAttribute(attribute);
        if (value) element.setAttribute(attribute, translateForLocale(value));
      }
    }
    const selector = document.getElementById("language");
    if (selector) selector.value = locale;
  }

  function setLocale(nextLocale) {
    if (!isSupportedLocale(nextLocale)) throw new RangeError("Unsupported wallet language");
    locale = nextLocale;
    storage.setItem("bi3lyx-language", locale);
    apply();
    onChange(locale);
  }

  apply();
  return Object.freeze({
    translate: translateForLocale,
    setLocale,
    get locale() { return locale; },
  });
}
