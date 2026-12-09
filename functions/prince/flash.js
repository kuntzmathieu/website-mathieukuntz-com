import { makeAfficheHandler } from './_affiche.js';

export const onRequestGet = makeAfficheHandler({
  source: 'feedback_flash',
  targetPath: '/prince/feedback/?src=flash&entry=flash&detail=flash_a3',
});
