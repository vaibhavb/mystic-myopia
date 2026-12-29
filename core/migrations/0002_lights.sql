-- Scene lighting per experience (Govee LAN control from the Pi). '' = leave the lights alone.
ALTER TABLE experiences ADD COLUMN light_color TEXT NOT NULL DEFAULT '';
ALTER TABLE experiences ADD COLUMN light_brightness INTEGER NOT NULL DEFAULT 80;

UPDATE experiences SET light_color='#ff2bd6' WHERE id='exp-dj'            AND light_color='';  -- club magenta
UPDATE experiences SET light_color='#ffc233' WHERE id='exp-magic-squares' AND light_color='';  -- antique gold
UPDATE experiences SET light_color='#1fd1c6' WHERE id='exp-escher'        AND light_color='';  -- teal
UPDATE experiences SET light_color='#7bd34a' WHERE id='exp-animals'       AND light_color='';  -- jungle green
UPDATE experiences SET light_color='#d9ffd0' WHERE id='exp-bureaucracy'   AND light_color='';  -- fluorescent office
UPDATE experiences SET light_color='#e01b1b' WHERE id='exp-scarface'      AND light_color='';  -- crimson
