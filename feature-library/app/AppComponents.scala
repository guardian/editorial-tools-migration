import com.gu.pandomainauth.{PanDomainAuthSettingsRefresher, S3BucketLoader}
import controllers.{Library, Login, Management}
import play.api.ApplicationLoader.Context
import play.api.BuiltInComponentsFromContext
import play.api.libs.ws.ahc.AhcWSComponents
import play.api.routing.Router
import play.filters.HttpFiltersComponents
import router.Routes
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider
import software.amazon.awssdk.regions.Region
import software.amazon.awssdk.services.s3.S3Client

class AppComponents(context: Context)
    extends BuiltInComponentsFromContext(context)
    with HttpFiltersComponents
    with AhcWSComponents
    with controllers.AssetsComponents {

  private val pandaDomain = configuration.get[String]("pandomain.domain")
  private val host = s"https://feature-library.$pandaDomain"

  protected def pandaSettingsLoader: S3BucketLoader = {
    val s3Client = S3Client
      .builder()
      .credentialsProvider(DefaultCredentialsProvider.builder().build())
      .region(Region.EU_WEST_1)
      .build()
    S3BucketLoader.forAwsSdkV2(s3Client, "pan-domain-auth-settings")
  }

  lazy val panDomainSettings: PanDomainAuthSettingsRefresher = PanDomainAuthSettingsRefresher(
    domain = pandaDomain,
    system = "feature-library",
    pandaSettingsLoader
  )

  private lazy val management = new Management(controllerComponents)
  private lazy val login = new Login(controllerComponents, wsClient, panDomainSettings, host)
  private lazy val library = new Library(controllerComponents, wsClient, panDomainSettings, host, assets)

  override lazy val router: Router = new Routes(httpErrorHandler, management, login, library)
}
