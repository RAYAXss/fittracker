/* Passerelle vers les fonctions du téléphone. Assemblé par construire.mjs, chargé avant local.js. */
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Preferences } from '@capacitor/preferences';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Health } from '@capgo/capacitor-health';
import Anthropic from '@anthropic-ai/sdk';

const natif = Capacitor.isNativePlatform(), N = window.Natif = { Anthropic, natif, plateforme: Capacitor.getPlatform() };
if (natif) {
  document.documentElement.classList.add('natif');
  N.coffre = {
    lire: async key => (await Preferences.get({ key })).value,
    ecrire: (key, value) => Preferences.set({ key, value }),
  };

  N.partager = async (nom, texte) => {
    const { uri } = await Filesystem.writeFile({ path: nom, data: texte, directory: Directory.Cache, encoding: Encoding.UTF8 });
    try { await Share.share({ title: nom, files: [uri] }); } catch (e) { /* feuille de partage fermée */ }
  };

  /* Rappels : programmés sur l'appareil, sans serveur. liste = [{id, titre, texte, page, jour (0 = dimanche, absent = tous les jours), h, m}] */
  N.rappels = {
    autoriser: async () => (await LocalNotifications.requestPermissions()).display === 'granted',
    autorise: async () => (await LocalNotifications.checkPermissions()).display === 'granted',
    programmer: async liste => {
      const { notifications } = await LocalNotifications.getPending();
      if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map(n => ({ id: n.id })) });
      if (liste.length) await LocalNotifications.schedule({ notifications: liste.map(r => ({
        id: r.id, title: r.titre, body: r.texte, extra: { page: r.page }, isExactNotification: false,
        schedule: { on: { ...(r.jour === undefined ? {} : { weekday: r.jour + 1 }), hour: r.h, minute: r.m }, allowWhileIdle: true },
      })) });
    },
  };
  LocalNotifications.addListener('localNotificationActionPerformed', a => {
    const page = a.notification.extra?.page;
    if (page) window.addEventListener('ft-pret', () => window.showPage(page), { once: true });
    if (page && window.Atlas?.pret) window.showPage(page);
  });

  /* Santé : lecture seule d'Apple Santé ou de Health Connect. */
  const TYPES = ['steps', 'calories', 'weight', 'sleep', 'restingHeartRate', 'workouts'], deux = n => String(n).padStart(2, '0');
  const jour = d => { d = new Date(d); return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`; };
  const sport = t => /strength|weightlifting|coretraining|calisthenics|press|deadlift|curl|raise|crunch|plank/i.test(t) ? 'muscu' : /pilates|barre$/i.test(t) ? 'pilates' : /yoga|flexibility|stretching|cooldown|mindandbody|taichi/i.test(t) ? 'mobilite' : 'cardio';
  N.sante = {
    disponible: async () => (await Health.isAvailable()).available,
    autoriser: () => Health.requestAuthorization({ read: TYPES, write: [] }),
    lire: async nb => {
      const debut = new Date(); debut.setHours(0, 0, 0, 0); debut.setDate(debut.getDate() - nb + 1);
      const p = { startDate: debut.toISOString(), endDate: new Date().toISOString() }, o = {}, j = d => o[jour(d)] ||= {};
      const essai = async f => { try { await f(); return 1; } catch (e) { console.warn('santé', e?.message); return 0; } }; // une donnée refusée n'empêche pas les autres
      const n = await Promise.all([
        essai(async () => (await Health.queryAggregated({ ...p, dataType: 'steps', bucket: 'day', aggregation: 'sum' })).samples.forEach(s => { if (s.value > 0) j(s.startDate).pas = Math.round(s.value); })),
        essai(async () => (await Health.queryAggregated({ ...p, dataType: 'calories', bucket: 'day', aggregation: 'sum' })).samples.forEach(s => { if (s.value > 0) j(s.startDate).kcal_actives = Math.round(s.value); })),
        essai(async () => (await Health.readSamples({ ...p, dataType: 'weight', limit: 500, ascending: true })).samples.forEach(s => { if (s.value >= 30 && s.value <= 250) j(s.startDate).poids = s.value; })),
        essai(async () => (await Health.readSamples({ ...p, dataType: 'restingHeartRate', limit: 500, ascending: true })).samples.forEach(s => { j(s.startDate).fc_repos = Math.round(s.value); })),
        essai(async () => {
          const t = {}; // montre et téléphone notent la même nuit : on garde la source la plus complète
          (await Health.readSamples({ ...p, dataType: 'sleep', limit: 5000, ascending: true })).samples.forEach(s => {
            const dort = x => x !== 'awake' && x !== 'inBed', src = s.sourceId || s.sourceName || '';
            const min = s.stages?.length ? s.stages.filter(x => dort(x.stage)).reduce((a, x) => a + x.durationMinutes, 0) : dort(s.sleepState) ? (new Date(s.endDate) - new Date(s.startDate)) / 6e4 : 0;
            const k = jour(s.endDate); (t[k] ||= {})[src] = (t[k][src] || 0) + min;
          });
          for (const k in t) { const h = Math.max(...Object.values(t[k])) / 60; if (h > 0 && h <= 24) (o[k] ||= {}).sommeil_h = Math.round(h * 10) / 10; }
        }),
        essai(async () => (await Health.queryWorkouts({ ...p, limit: 200 })).workouts.forEach(w => {
          const min = Math.round((new Date(w.endDate) - new Date(w.startDate)) / 6e4), d = new Date(w.startDate);
          if (min >= 1 && min <= 1440) (j(d).seances ||= []).push({ nom: w.workoutType, sport: sport(w.workoutType), debut: `${jour(d)} ${deux(d.getHours())}:${deux(d.getMinutes())}`, duree: min, kcal: Math.round(w.totalEnergyBurned || 0) || null });
        })),
      ]);
      if (!n.some(Boolean)) throw new Error('aucune lecture');
      return o;
    },
  };

  /* Bouton retour d'Android : ferme ce qui est ouvert, revient à Jour, puis quitte. */
  App.addListener('backButton', () => { if (!window.Atlas?.retour()) App.minimizeApp(); });
}
