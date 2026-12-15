import type { TranscriptionJobDetail } from '@shared/types/transcription.type';
import type {
  IUpdateActorsUseCase,
  UpdateActorsCommand,
} from '@domain/use-cases/transcription.use-case';
import type { ITranscriptionJobRepositoryPort } from '@domain/ports/job-repository.port';
import { NotFoundError, ValidationError } from '@domain/errors/domain.error';
import { recalculateActorProfiles } from '@domain/services/actor-metrics.service';

export class UpdateActorsImpl implements IUpdateActorsUseCase {
  constructor(private readonly repository: ITranscriptionJobRepositoryPort) {}

  async execute(command: UpdateActorsCommand): Promise<TranscriptionJobDetail> {
    const detail = await this.repository.findJobDetailById(command.jobId);
    if (!detail) {
      throw new NotFoundError(`No existe el trabajo "${command.jobId}".`);
    }

    const metadataByActor = new Map(
      detail.actors.map((actor) => [
        actor.actorId,
        {
          rawTag: actor.rawSpeakerTag,
          displayName: actor.displayName,
          suggestedName: actor.suggestedName,
          colorToken: actor.colorToken,
        },
      ]),
    );

    if (command.action === 'rename') {
      const cleanName = command.displayName.trim();
      if (!cleanName) {
        throw new ValidationError('El nombre del actor no puede estar vacío.');
      }
      const meta = metadataByActor.get(command.actorId);
      if (!meta) {
        throw new NotFoundError(`No existe el actor "${command.actorId}".`);
      }
      meta.displayName = cleanName;
      const updatedActors = recalculateActorProfiles(detail.turns, metadataByActor);
      await this.repository.replaceActorsAndTurns(command.jobId, updatedActors, detail.turns);
    } else {
      if (command.sourceActorId === command.targetActorId) {
        throw new ValidationError('El actor origen y destino deben ser diferentes.');
      }
      if (!metadataByActor.has(command.sourceActorId) || !metadataByActor.has(command.targetActorId)) {
        throw new NotFoundError('Uno de los actores a fusionar no existe.');
      }

      const updatedTurns = detail.turns.map((turn) =>
        turn.actorId === command.sourceActorId
          ? { ...turn, actorId: command.targetActorId }
          : turn,
      );
      metadataByActor.delete(command.sourceActorId);
      const updatedActors = recalculateActorProfiles(updatedTurns, metadataByActor);
      await this.repository.replaceActorsAndTurns(command.jobId, updatedActors, updatedTurns);
    }

    const refreshed = await this.repository.findJobDetailById(command.jobId);
    if (!refreshed) {
      throw new NotFoundError(`No se pudo recargar el trabajo "${command.jobId}".`);
    }
    return refreshed;
  }
}
