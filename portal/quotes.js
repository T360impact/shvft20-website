// A quote a day for Athlete Lab, the same one for everyone. Each line was found
// in the person's own book or speech, or in a dated record of it, and keeps its
// original wording. Add one only with its source: many famous lines online were
// never said by the person they are credited to.
/** @typedef {{ words: string, who: string, role: string, from: string }} Quote */
const q = (words, who, role, from) => ({ words, who, role, from });
/** @type {Quote[]} */
export const QUOTES = [
  q('Pressure is a privilege.', 'Billie Jean King', 'Tennis champion', 'Title of her book, 2008'),
  q('Put yourself close to your work, bear hard upon it, stay by it, and get it done.', 'John Wanamaker', 'Department store founder', 'Maxims of Life and Business, 1923'),
  q('Predicting rain doesn\'t count; building arks does.', 'Warren Buffett', 'Investor, Berkshire Hathaway', 'His 2001 letter to shareholders'),
  q('If there is no struggle there is no progress.', 'Frederick Douglass', 'Campaigner against slavery', 'Speech in New York, 1857'),
  q('Never say die, however hopeless the score may sound against you.', 'Dorothea Lambert Chambers', 'Seven-time Wimbledon champion', 'Lawn Tennis for Ladies, 1910'),
  q('To do a common thing uncommonly well brings success.', 'Henry J. Heinz', 'Food company founder', 'Quoted in a history of Western Pennsylvania, 1915'),
  q('Plans are worthless, but planning is everything.', 'Dwight D. Eisenhower', 'General and US president, repeating an army saying', 'Speech in Washington, 1957'),
  q('No human is limited.', 'Eliud Kipchoge', 'Marathon runner', 'After running the distance in under two hours, 2019'),
  q('Lost time is never found again.', 'Benjamin Franklin', 'Printer, inventor and statesman', 'The Way to Wealth, 1758'),
  q('Optimism is the faith that leads to achievement.', 'Helen Keller', 'Writer and disability campaigner', 'Optimism, 1903'),
  q('After all, courage and nerve are largely matters of habit.', 'K. S. Ranjitsinhji', 'England cricketer', 'The Jubilee Book of Cricket, 1897'),
  q('I believe the true road to preeminent success in any line is to make yourself master in that line.', 'Andrew Carnegie', 'Steel maker and library founder', 'Autobiography, 1920'),
  q('One never notices what has been done; one can only see what remains to be done.', 'Marie Curie', 'Scientist, twice a Nobel Prize winner', 'Letter to her brother, 1894'),
  q('In learning to dive, as in learning to swim, the first object is to overcome fear.', 'Annette Kellermann', 'Swimmer and diver', 'How to Swim, 1918'),
  q('Not to be afraid is something, but courage to go straight on is infinitely more.', 'John Wanamaker', 'Department store founder', 'Maxims of Life and Business, 1923'),
  q('Perfect confidence and a calm mind are necessary for the success of every stroke.', 'Harry Vardon', 'Six-time Open golf champion', 'The Complete Golfer, 1905'),
  q('I have built my own factory on my own ground.', 'Madam C. J. Walker', 'Hair care entrepreneur', 'Speech in Chicago, 1912'),
  q('The time to repair the roof is when the sun is shining.', 'John F. Kennedy', 'US president', 'State of the Union address, 1962'),
  q('In match play remember that a game is never lost until it is won.', 'Dorothea Lambert Chambers', 'Seven-time Wimbledon champion', 'Lawn Tennis for Ladies, 1910'),
  q('Little strokes fell great oaks.', 'Benjamin Franklin', 'Printer, inventor and statesman', 'The Way to Wealth, 1758'),
  q('Nothing ever comes to me, that is worth having, except as the result of hard work.', 'Booker T. Washington', 'Teacher and college founder', 'Up from Slavery, 1901'),
  q('Luck is a combination of confidence and getting the breaks.', 'Christy Mathewson', 'Baseball pitcher', 'Pitching in a Pinch, 1912'),
  q('You can never ride on the wave that came in and went out yesterday.', 'John Wanamaker', 'Department store founder', 'Maxims of Life and Business, 1923'),
  q('Life is long enough, if you know how to use it.', 'Seneca', 'Roman philosopher', 'On the Shortness of Life, about AD 49'),
  q('Practice, persevering practice, in games and elsewhere, is the only means of arriving at a high standard.', 'K. S. Ranjitsinhji', 'England cricketer', 'The Jubilee Book of Cricket, 1897'),
  q('I tell you genius is hard work, stick-to-it-iveness, and common sense.', 'Thomas Edison', 'Inventor and company founder', 'Edison: His Life and Inventions, 1910'),
  q('Failure is impossible.', 'Susan B. Anthony', 'Votes for women campaigner', 'Her last public speech, 1906'),
  q('Haste will affect your nerves and spoil your play.', 'Harry Vardon', 'Six-time Open golf champion', 'The Complete Golfer, 1905'),
  q('Be sure that before you go into an enterprise you see your way clear to stay through to a successful end.', 'John D. Rockefeller', 'Oil company founder', 'Random Reminiscences, 1909'),
  q('Nothing great was ever achieved without enthusiasm.', 'Ralph Waldo Emerson', 'Writer', 'Essays, 1841'),
  q('Use your brain, and always know what you are trying to do.', 'Dorothea Lambert Chambers', 'Seven-time Wimbledon champion', 'Lawn Tennis for Ladies, 1910'),
  q('Any one thing well done is worth living and working for.', 'John Wanamaker', 'Department store founder', 'Maxims of Life and Business, 1923'),
  q('We learn wisdom from failure much more than from success.', 'Samuel Smiles', 'Writer', 'Self-Help, 1859'),
  q('Continual practice is the secret of success in batting.', 'W. G. Grace', 'England cricketer', 'Cricketing Reminiscences, 1899'),
  q('Diligence is the mother of good luck.', 'Benjamin Franklin', 'Printer, inventor and statesman', 'The Way to Wealth, 1758'),
  q('Feel that you can always learn something from somebody else.', 'Booker T. Washington', 'Teacher and college founder', 'Character Building, 1902'),
  q('Wisdom is the daughter of experience.', 'Leonardo da Vinci', 'Artist and engineer', 'His notebooks, about 1500')];
/** The quote of the day: each in turn. @param {string} today */
export const quoteFor = (today) => QUOTES[Math.floor(Date.parse(`${today}T00:00:00Z`) / 864e5) % QUOTES.length];
