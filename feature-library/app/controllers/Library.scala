package controllers

import com.gu.pandomainauth.PanDomainAuthSettingsRefresher
import play.api.libs.ws.WSClient
import play.api.mvc.{Action, AnyContent, BaseController, ControllerComponents}

class Library(
    override val controllerComponents: ControllerComponents,
    override val wsClient: WSClient,
    override val panDomainSettings: PanDomainAuthSettingsRefresher,
    override val host: String,
    assets: Assets
) extends BaseController
    with PanDomainAuthActions {

  def redirectToLibrary: Action[AnyContent] = AuthAction {
    Redirect("/library/")
  }

  def at(file: String): Action[AnyContent] = AuthAction.async { request =>
    assets.at("/public/library", file)(request)
  }
}
