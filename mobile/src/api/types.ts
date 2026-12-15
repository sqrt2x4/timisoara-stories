export type LocationMarker = {
  id: string;
  name: string;
  description: string;
  latitude: number;
  longitude: number;
  challengeId: string;
};

export type Story = {
  id: string;
  title: string;
  description: string;
};

export type Fragment = {
  id: string;
  storyId: string;
  title: string;
  text: string;
  order: number;
  locationName: string;
};

export type Collection = {
  fragments: CollectionFragment[];
  stories: CollectionStory[];
  collected: number;
  total: number;
  progress: number;
  badges: Badge[];
};

export type PublicPlayerProfile = {
  username: string;
  avatarUrl: string | null;
  stories: Array<{
    id: string;
    title: string;
    collected: number;
    total: number;
    progress: number;
    completed: boolean;
  }>;
  fragments: Array<{
    id: string;
    storyId: string;
    title: string;
    order: number;
  }>;
  badges: Badge[];
  collected: number;
  total: number;
  progress: number;
};

export type CollectionFragment = Fragment & {
  collected: boolean;
  text: string | null;
  collectedAt: string | null;
};

export type Badge = {
  id: string;
  unlocked: boolean;
  progress: number;
  target: number;
};

export type Completion = {
  title: string;
  text: string;
  reward: string;
};

export type CollectionStory = Story & {
  collected: number;
  total: number;
  progress: number;
  completed: boolean;
  completion: Completion | null;
};

export type StoryProgress = {
  story: Story;
  collected: number;
  total: number;
  progress: number;
  completed: boolean;
  completion: Completion | null;
};

export type Challenge = {
  id: string;
  locationId: string;
  prompt: string;
  hint: string;
  completed: boolean;
  correctAnswer: string | null;
};

export type LocationChallengeSet = {
  locationId: string;
  completed: boolean;
  completedCount: number;
  total: number;
  challenges: Challenge[];
};

type SolveResultBase = {
  message: string;
  placeCompleted: boolean;
  storyCompleted: boolean;
  completion: Completion | null;
};

export type SolveResult =
  | (SolveResultBase & {
      correct: true;
      alreadyCollected: boolean;
      correctAnswer: string;
      fragment: Fragment;
    })
  | (SolveResultBase & {
      correct: false;
      correctAnswer: null;
    });
