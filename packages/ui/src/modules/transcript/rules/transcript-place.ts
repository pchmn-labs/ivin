export interface TranscriptPlace {
  readonly firstIndex: number
  readonly atEnd: boolean
  // The first row in view and how far its top is from the view's top.
  readonly rowId: string | undefined
  readonly offset: number
}

export const placeToRestore = (place: TranscriptPlace | null, firstIndex: number) =>
  place === null || place.firstIndex !== firstIndex || place.atEnd ? undefined : place
