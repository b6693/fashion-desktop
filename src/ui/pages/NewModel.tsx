import { useNavigate, useSearchParams } from 'react-router-dom';
import { useToast } from '../components/Toast';
import { emptyModelForm, ModelForm } from '../features/models/ModelForm';
import { he } from '../i18n/he';
import { routes } from '../routes';
import { useUseCases } from '../ServicesProvider';

/**
 * New model from scratch – stage 1 version of the wizard (docs/02-ui-spec.md §7): details only.
 * Source choice, sizes and files are added in stages 2, 6 and 7. Client / season can be preset from the URL.
 */
export const NewModelPage = () => {
  const useCases = useUseCases();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  return (
    <section>
      <h1>{he.models.createTitle}</h1>
      <ModelForm
        initial={emptyModelForm({ clientId: params.get('clientId'), seasonId: params.get('seasonId') })}
        clientEditable
        submitLabel={he.models.create}
        onSubmit={(values) => useCases.models.create(values)}
        onSaved={(model) => {
          toast(he.models.created);
          navigate(routes.modelCard(model.id));
        }}
        onCancel={() => navigate(-1)}
      />
      <p className="muted">{he.models.sizesLater}</p>
    </section>
  );
};
