/* ONE school-site cloak list for the whole site.
   The Settings picker and preview, the site's own tab, the cloaked game tab
   and the auto-launch tab all read this file, so they cannot disagree. */
(function () {
  'use strict';

  /* Shown in Settings. [name, favicon domain, home page] */
  var PICKER = [
    ['Google Classroom', 'classroom.google.com', 'https://classroom.google.com/'],
    ['Google Drive', 'drive.google.com', 'https://drive.google.com/'],
    ['Gmail', 'mail.google.com', 'https://mail.google.com/'],
    ['Canvas', 'instructure.com', 'https://www.instructure.com/'],
    ['Canva', 'canva.com', 'https://www.canva.com/'],
    ['Microsoft 365', 'microsoft365.com', 'https://m365.cloud.microsoft/search?from=PortalHome&auth=2&origindomain=microsoft365&client-request-id=8f00c2ca-b9d5-43f0-9056-d1cca74442ba'],
    ['NoRedInk', 'noredink.com', 'https://www.noredink.com/learn/home'],
    ['Neptune Navigate', 'neptunenavigate.com', 'https://universal.neptunenavigate.com/course/view/j6orc8CW0xCrSodEmuZ4rAMl32Ml32'],
    ['Pear Assessment', 'peardeck.com', 'https://assessment.peardeck.com/home/assignments'],
    ['Membean', 'membean.com', 'https://membean.com/dashboard'],
    ['i-Ready Reading', 'i-ready.com', 'https://login.i-ready.com/mspro/dashboard/home'],
    ['i-Ready Math', 'i-ready.com', 'https://login.i-ready.com/mspro/dashboard/home'],
    ['DeltaMath', 'deltamath.com', 'https://www.deltamath.com/app/student/4796542/upcoming'],
    ['ExploreLearning Gizmos', 'explorelearning.com', 'https://apps.explorelearning.com/gizmos?altRedirectID=0'],
    ['Progress Learning', 'progresslearning.com', 'https://app.progresslearning.com/classlink?code=c1774361678626941d7d1c9cfefa3f6fbd4cbdf674eca2&response_type=code'],
    ['Student Support Time', 'studentsupporttime.com', 'https://forsyth.studentsupporttime.com/SHome#!/app/dashboard'],
    ['Kahoot', 'kahoot.it', 'https://kahoot.it/'],
    ['Nearpod', 'nearpod.com', 'https://nearpod.com/student/'],
  ];

  /* Older cloak names that a saved choice may still use. They are not in
     the picker, but they still resolve to a name and picture. */
  var MORE = [
    ['Khan Academy', 'https://www.khanacademy.org/'],
    ['Coursera', 'https://www.coursera.org/'],
    ['edX', 'https://www.edx.org/'],
    ['Quizlet', 'https://quizlet.com/'],
    ['Grammarly', 'https://www.grammarly.com/'],
    ['Clever', 'https://clever.com/'],
    ['Blackboard', 'https://www.blackboard.com/'],
    ['Moodle', 'https://moodle.org/'],
    ['Schoology', 'https://www.scholology.com/'],
    ['Null X', 'https://about:blank/'],
    ['Google Slides', 'https://slides.google.com/'],
    ['Google Sheets', 'https://sheets.google.com/'],
    ['IXL', 'https://www.ixl.com/'],
    ['Prodigy', 'https://www.prodigygame.com/'],
    ['BrainPOP', 'https://www.brainpop.com/'],
    ['PBS Kids', 'https://pbskids.org/'],
    ['Starfall', 'https://www.starfall.com/'],
    ['ABCmouse', 'https://www.abcmouse.com/'],
    ['Duolingo', 'https://www.duolingo.com/'],
    ['Code.org', 'https://code.org/'],
    ['Scholastic', 'https://www.scholastic.com/'],
    ['National Geographic Kids', 'https://kids.nationalgeographic.com/'],
    ['Wolfram Alpha', 'https://www.wolframalpha.com/'],
    ['Chegg', 'https://www.chegg.com/'],
    ['Pearson', 'https://www.pearson.com/'],
    ['Houghton Mifflin Harcourt', 'https://www.hmhco.com/'],
    ['McGraw Hill', 'https://www.mheducation.com/'],
    ['Desmos', 'https://www.desmos.com/'],
    ['CK-12', 'https://www.ck12.org/'],
    ['TED-Ed', 'https://ed.ted.com/'],
    ['Britannica', 'https://www.britannica.com/'],
    ['Smithsonian Learning Lab', 'https://learninglab.si.edu/'],
    ['Common App', 'https://www.commonapp.org/'],
    ['College Board', 'https://www.collegeboard.org/'],
    ['Khan Academy Kids', 'https://www.khanacademy.org/khan-academy-kids'],
    ['SplashLearn', 'https://www.splashlearn.com/'],
    ['Quizizz', 'https://quizizz.com/'],
    ['Edpuzzle', 'https://edpuzzle.com/'],
    ['Notion', 'https://www.notion.so/'],
    ['OpenStax', 'https://openstax.org/'],
    ['Crash Course', 'https://thecrashcourse.com/'],
    ['BBC Bitesize', 'https://www.bbc.co.uk/bitesize'],
    ['Skillshare', 'https://www.skillshare.com/'],
    ['Udemy', 'https://www.udemy.com/'],
    ['LinkedIn Learning', 'https://www.linkedin.com/learning/'],
    ['Harvard Online', 'https://online.harvard.edu/'],
    ['Mystery Science', 'https://mysteryscience.com/'],
    ['Reading IQ', 'https://www.readingiq.com/'],
    ['CodeSpark', 'https://codespark.org/'],
    ['Brighterly', 'https://brighterly.com/'],
    ['Storynory', 'https://www.storynory.com/'],
    ['CoolMath', 'https://www.coolmath.com/'],
    ['DOGOnews', 'https://www.dogonews.com/'],
    ['Brainscape', 'https://www.brainscape.com/'],
    ['Piazza', 'https://piazza.com/'],
    ['Quizalize', 'https://www.quizalize.com/'],
    ['Classkick', 'https://www.classkick.com/'],
    ['Peergrade', 'https://www.peergrade.io/'],
    ['Open Yale Courses', 'https://oyc.yale.edu/'],
    ['MIT OpenCourseWare', 'https://ocw.mit.edu/'],
    ['FutureLearn', 'https://www.futurelearn.com/'],
    ['MasterClass', 'https://www.masterclass.com/'],
    ['Codecademy', 'https://www.codecademy.com/'],
    ['freeCodeCamp', 'https://www.freecodecamp.org/'],
    ['Pluralsight', 'https://www.pluralsight.com/'],
    ['DataCamp', 'https://www.datacamp.com/'],
    ['Tynker', 'https://www.tynker.com/'],
    ['Scratch', 'https://scratch.mit.edu/'],
    ['Outschool', 'https://outschool.com/'],
    ['Epic!', 'https://www.getepic.com/'],
    ['XtraMath', 'https://xtramath.org/'],
    ['Babbel', 'https://www.babbel.com/'],
    ['Rosetta Stone', 'https://www.rosettastone.com/'],
    ['Memrise', 'https://www.memrise.com/'],
    ['Busuu', 'https://www.busuu.com/'],
    ['Fluenz', 'https://fluenz.com/'],
    ['Mango Languages', 'https://mangolanguages.com/'],
    ['Pimsleur', 'https://www.pimsleur.com/'],
    ['Glossika', 'https://ai.glossika.com/'],
    ['Lingodeer', 'https://www.lingodeer.com/'],
    ['Drops', 'https://languagedrops.com/'],
    ['Yousician', 'https://yousician.com/'],
    ['Simply Piano', 'https://www.joytunes.com/simply-piano'],
    ['Flowkey', 'https://www.flowkey.com/'],
    ['Synthesia', 'https://synthesiagame.com/'],
    ['Skoove', 'https://www.skoove.com/'],
    ['Perfect Ear', 'https://www.perfectear.app/'],
    ['ToneGym', 'https://www.tonegym.co/'],
    ['Soundgym', 'https://www.soundgym.co/'],
    ['Musictheory.net', 'https://www.musictheory.net/'],
    ['Teoria', 'https://www.teoria.com/'],
    ['Audible', 'https://www.audible.com/'],
    ['Libby', 'https://libbyapp.com/'],
    ['Hoopla', 'https://www.hoopladigital.com/'],
    ['Scribd', 'https://www.scribd.com/'],
    ['Wattpad', 'https://www.wattpad.com/'],
    ['Goodreads', 'https://www.goodreads.com/'],
    ['StoryGraph', 'https://app.thestorygraph.com/'],
    ['BookBub', 'https://www.bookbub.com/'],
    ['LibraryThing', 'https://www.librarything.com/'],
    ['Project Gutenberg', 'https://www.gutenberg.org/'],
  ];

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ""); }
    catch (e) { return ""; }
  }

  function favicon(domain) {
    var host = String(domain || '').trim();
    if (!host) return '';
    return 'https://www.google.com/s2/favicons?sz=64&domain=' + encodeURIComponent(host);
  }

  var entries = [];
  var byName = {};
  function add(name, domain, home, inPicker) {
    var clean = String(domain || hostOf(home));
    var entry = {
      name: name, domain: clean, home: home,
      image: favicon(clean), picker: !!inPicker
    };
    entries.push(entry);
    byName[name.toLowerCase()] = entry;
  }
  PICKER.forEach(function (row) { add(row[0], row[1], row[2], true); });
  MORE.forEach(function (row) { add(row[0], "", row[1], false); });

  window.NXCloakList = {
    entries: entries,
    picker: entries.filter(function (e) { return e.picker; }),
    get: function (name) { return byName[String(name || "").trim().toLowerCase()] || null; },
    resolve: function (name) {
      var entry = this.get(name);
      if (!entry) return null;
      return {
        name: entry.name, title: entry.name, domain: entry.domain,
        image: entry.image,
        redirect: entry.home === "about:blank" ? "" : entry.home
      };
    },
    favicon: favicon
  };
})();
