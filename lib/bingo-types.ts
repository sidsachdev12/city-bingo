export type BingoTask = {
  id: number;
  description: string;
  sortOrder: number;
  completed: boolean;
};

export type BingoGame = {
  teamName: string;
  tasks: BingoTask[];
};
