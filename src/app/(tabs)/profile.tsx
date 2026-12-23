import { Profile } from '../../Profile';
import { useSession } from '../../Session';
import { SignIn } from '../../SignIn';

export default function MyProfile() {
  const { session } = useSession();
  const username = session?.account.username;
  return username ? <Profile key={username} username={username} ownTab /> : <SignIn />;
}
