The jukebox's songs are not in the repository: they are licensed recordings,
so this folder holds only tracks.json, and *.m4a here is ignored by git
(see the arcade's .gitignore). Without them the game is silent and plays as
normal; the jukebox lists the songs greyed out.

To add them, put the files here under these names, then rebuild (npm run
build) or restart the dev server. Which songs they were is kept outside the
repository.

  song1.m4a   the shift's opening song (its cues steer the first two turns)
  song2.m4a   sunrise, then the garden community
  song3.m4a   the shopping strip between properties
  song4.m4a   no fixed moment
  song5.m4a   the lobby, and The Larkspur
  song6.m4a   the garden community and The Larkspur
  song7.m4a   Skyline Tower
  song8.m4a   Skyline Tower
  song9.m4a   the score screen

Another format (mp3, ogg, wav) works too: change "file" in tracks.json.

What tracks.json says about each song:

  title  the name the jukebox shows
  start  the second the 30-second highlight begins
  cues   turns the truck makes by itself at those seconds of the song
  when   a moment of the game the song belongs to:
           start     the shift opens with it
           sunrise   follows the opening song (the sun comes up as it starts)
           finale    the last 21 seconds of the shift
           lobby     while crews join
           results   the score screen
  full   in the lobby and on the score screen, play to the end of the file
  where  the parts of town the song belongs to; while the truck is there the
         music is one of that place's songs, in the order they are listed:
           garden    Cypress Gardens
           strip     the shopping strip between properties (Filiberto's and the rest)
           luxury    The Larkspur
           urban     Skyline Tower
